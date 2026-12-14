BEGIN;

-- Update agentx_accept_seller_quote to accept 'queria', written quantities (um..dez),
-- and return productId when a quote has expired so the backend can refresh it.
CREATE OR REPLACE FUNCTION public.agentx_accept_seller_quote(
  p_user uuid, p_contact uuid, p_source_message text, p_phone text,
  p_quantity integer, p_method text, p_order_number text, p_quoted_message text DEFAULT NULL
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  phone text := regexp_replace(COALESCE(p_phone, ''), '\D', '', 'g');
  buyer public.contacts%ROWTYPE;
  inbound public.messages%ROWTYPE;
  quote public.agentx_seller_conversation_quotes%ROWTYPE;
  settings public.agentx_seller_settings%ROWTYPE;
  destination jsonb;
  order_row jsonb;
  item public.order_items%ROWTYPE;
  parts text[];
  qty_token text;
  parsed_qty integer;
  method text;
  result_status text;
BEGIN
  IF p_user IS NULL OR p_contact IS NULL OR length(btrim(COALESCE(p_source_message, ''))) NOT BETWEEN 1 AND 160
    OR phone !~ '^[1-9][0-9]{7,14}$' OR p_quantity IS NULL OR p_quantity NOT BETWEEN 1 AND 999
    OR (p_method IS NOT NULL AND p_method NOT IN ('mpesa', 'emola', 'bank_transfer'))
    OR length(btrim(COALESCE(p_order_number, ''))) NOT BETWEEN 1 AND 100 THEN
    RETURN jsonb_build_object('status', 'invalid');
  END IF;

  PERFORM public.agentx_lock_seller_conversation(p_user, p_contact);
  SELECT * INTO buyer FROM public.contacts c WHERE c.id = p_contact AND c.user_id = p_user;
  IF NOT FOUND OR regexp_replace(COALESCE(buyer.phone, ''), '\D', '', 'g') IS DISTINCT FROM phone
    OR buyer.ai_paused IS TRUE THEN
    RETURN jsonb_build_object('status', 'invalid');
  END IF;

  SELECT * INTO inbound FROM public.messages m WHERE m.user_id = p_user AND m.contact_id = p_contact
    AND m.msg_id = p_source_message AND m.type = 'inbound' AND m.agentx_live_ingress IS TRUE AND m.agentx_conversation_seq IS NOT NULL;
  IF NOT FOUND THEN RETURN jsonb_build_object('status', 'invalid'); END IF;

  parts := regexp_match(
    btrim(regexp_replace(translate(lower(normalize(left(inbound.text, 501))),
      'çãáàâéêíóõôú‐‑‒–—―', 'caaaaeeiooou------'), '[[:space:]]+', ' ', 'g')),
    '^(?:peco|quero|queria|manda|envia|fico com|vou levar) ([1-9][0-9]{0,2}|um|uma|dois|duas|tres|quatro|cinco|seis|sete|oito|nove|dez)(?: unidades?)?(?: (?:por|via) (m[- ]?pesa|e[- ]?mola|transferencia bancaria|banco))?(?:,? por favor)?[.!]?$'
  );
  IF parts IS NULL THEN
    RETURN jsonb_build_object('status', 'invalid');
  END IF;

  qty_token := parts[1];
  parsed_qty := CASE qty_token
    WHEN 'um' THEN 1 WHEN 'uma' THEN 1
    WHEN 'dois' THEN 2 WHEN 'duas' THEN 2
    WHEN 'tres' THEN 3 WHEN 'quatro' THEN 4
    WHEN 'cinco' THEN 5 WHEN 'seis' THEN 6
    WHEN 'sete' THEN 7 WHEN 'oito' THEN 8
    WHEN 'nove' THEN 9 WHEN 'dez' THEN 10
    ELSE qty_token::integer
  END;

  method := CASE
    WHEN parts[2] LIKE 'm%pesa' THEN 'mpesa'
    WHEN parts[2] LIKE 'e%mola' THEN 'emola'
    WHEN parts[2] IN ('transferencia bancaria', 'banco') THEN 'bank_transfer'
  END;
  IF parsed_qty IS DISTINCT FROM p_quantity OR method IS DISTINCT FROM p_method OR length(inbound.text) > 500 THEN
    RETURN jsonb_build_object('status', 'invalid');
  END IF;

  SELECT * INTO quote FROM public.agentx_seller_conversation_quotes q
    WHERE q.user_id = p_user AND q.contact_id = p_contact AND q.accepted_message_id = p_source_message;
  IF FOUND THEN
    IF p_quoted_message IS NOT NULL AND p_quoted_message <> quote.outbound_message_id THEN
      RETURN jsonb_build_object('status', 'intervening');
    END IF;
    SELECT to_jsonb(o) INTO order_row FROM public.orders o WHERE o.id = quote.order_id AND o.user_id = p_user
      AND o.contact_id = p_contact AND o.customer_phone = phone;
    IF NOT FOUND THEN RETURN jsonb_build_object('status', 'missing'); END IF;
    result_status := 'replayed';
  ELSE
    SELECT * INTO quote FROM public.agentx_seller_conversation_quotes q WHERE q.user_id = p_user AND q.contact_id = p_contact
      AND q.outbound_sequence < inbound.agentx_conversation_seq ORDER BY q.outbound_sequence DESC LIMIT 1 FOR UPDATE;
    IF NOT FOUND OR quote.accepted_message_id IS NOT NULL THEN RETURN jsonb_build_object('status', 'missing'); END IF;
    IF quote.expires_at <= clock_timestamp() THEN
      RETURN jsonb_build_object('status', 'expired', 'productId', quote.product_id);
    END IF;
    IF (p_quoted_message IS NOT NULL AND p_quoted_message <> quote.outbound_message_id)
      OR quote.successor_sequence IS DISTINCT FROM inbound.agentx_conversation_seq
      OR NOT EXISTS (SELECT 1 FROM public.messages m WHERE m.user_id = p_user AND m.contact_id = p_contact
        AND m.msg_id = quote.outbound_message_id AND m.type = 'outbound' AND m.agentx_conversation_seq = quote.outbound_sequence
        AND m.timestamp <= inbound.timestamp) THEN
      RETURN jsonb_build_object('status', 'intervening');
    END IF;

    SELECT * INTO settings FROM public.agentx_seller_settings s WHERE s.user_id = p_user FOR SHARE;
    destination := settings.payment_destinations->COALESCE(p_method, settings.payment_method);
    IF NOT FOUND OR destination IS NULL OR nullif(btrim(destination->>'recipient'), '') IS NULL
      OR nullif(btrim(destination->>'name'), '') IS NULL THEN
      RETURN jsonb_build_object('status', 'payment_unavailable');
    END IF;
    order_row := public.agentx_seller_create_reserved_order(p_user, quote.product_id, p_quantity, phone, buyer.name, p_contact,
      p_method, p_order_number, p_source_message, quote.unit_price, quote.currency);
    IF order_row IS NULL OR order_row->>'user_id' IS DISTINCT FROM p_user::text
      OR order_row->>'contact_id' IS DISTINCT FROM p_contact::text OR order_row->>'customer_phone' IS DISTINCT FROM phone
      OR order_row->>'source_message_id' IS DISTINCT FROM p_source_message THEN
      RAISE EXCEPTION 'Dados do pedido associados a outra confirmação' USING ERRCODE = '22023';
    END IF;
    result_status := 'accepted';
  END IF;

  SELECT * INTO item FROM public.order_items i WHERE i.order_id = (order_row->>'id')::uuid
    AND (i.product_id = quote.product_id OR (result_status = 'replayed' AND i.product_id IS NULL))
    AND i.quantity = p_quantity AND i.unit_price = quote.unit_price;
  IF NOT FOUND OR order_row->>'currency' IS DISTINCT FROM quote.currency
    OR (p_method IS NOT NULL AND order_row->>'payment_method' IS DISTINCT FROM p_method) THEN
    RAISE EXCEPTION 'Dados do pedido diferem da proposta' USING ERRCODE = '22023';
  END IF;
  IF result_status = 'accepted' THEN
    UPDATE public.agentx_seller_conversation_quotes SET accepted_message_id = p_source_message, order_id = (order_row->>'id')::uuid
      WHERE user_id = p_user AND contact_id = p_contact AND outbound_message_id = quote.outbound_message_id;
  END IF;
  RETURN jsonb_build_object('status', result_status, 'order', order_row, 'quantity', item.quantity, 'productName', item.product_name);
END;
$$;

COMMIT;
NOTIFY pgrst, 'reload schema';
