import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { existsSync, promises as fs } from "node:fs";
import path from "node:path";
import { promisify } from "node:util";
import type { WAMessage, WASocket } from "@whiskeysockets/baileys";

const execFileAsync = promisify(execFile);
const SEARCH_TTL_MS = 5 * 60_000;
const MAX_DURATION_SEC = 900;

type MediaMode = "audio" | "video";

interface SearchItem {
  id: string;
  title: string;
  duration: number;
  url: string;
}

interface PendingSearch {
  mode: MediaMode;
  items: SearchItem[];
  expiresAt: number;
}

const pendingSearches = new Map<string, PendingSearch>();

const digitsOnly = (value?: string | null): string =>
  (value ?? "").split("@")[0].split(":")[0].replace(/\D/g, "");

const getAllowedAdminPhones = (): string[] => {
  const raw = [process.env.ADMIN_WHATSAPP_NUMBER, process.env.ADMIN_PHONE]
    .filter(Boolean)
    .join(",");
  return raw
    .split(",")
    .map((p) => digitsOnly(p))
    .filter(Boolean);
};

const isAdminSender = (msg: WAMessage): boolean => {
  if (msg.key?.fromMe === true) return true;
  const allowed = getAllowedAdminPhones();
  if (allowed.length === 0) {
    console.warn("[AdminMedia] ADMIN_WHATSAPP_NUMBER/ADMIN_PHONE não definido; apenas fromMe permitido.");
    return false;
  }
  const k = msg.key as any;
  const candidates = [k?.participant, k?.remoteJid, k?.participantAlt, k?.remoteJidAlt].map(digitsOnly).filter(Boolean);
  console.log("[AdminMedia] check", { fromMe: k?.fromMe, candidates, allowed });
  return candidates.some((c) => allowed.includes(c));
};

const getCookieArgs = (): string[] => {
  const cookiesPath = process.env.YT_DLP_COOKIES_PATH?.trim();
  if (cookiesPath && existsSync(cookiesPath)) {
    return ["--cookies", cookiesPath];
  }
  return [];
};

const formatDuration = (sec: number): string => {
  if (!Number.isFinite(sec) || sec <= 0) return "?:??";
  const s = Math.floor(sec);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  return h > 0
    ? `${h}:${String(m).padStart(2, "0")}:${String(r).padStart(2, "0")}`
    : `${m}:${String(r).padStart(2, "0")}`;
};

const cleanExpired = (now: number): void => {
  for (const [key, entry] of pendingSearches) {
    if (entry.expiresAt <= now) pendingSearches.delete(key);
  }
};

const isBotBlockedError = (err: unknown): boolean => {
  const e = err as { stderr?: string; message?: string } | undefined;
  return /sign in to confirm/i.test(`${e?.stderr ?? ""} ${e?.message ?? ""}`);
};

const safeFileName = (title: string, ext: string): string =>
  `${title.replace(/[^\p{L}\p{N}\s_-]/gu, "").trim().slice(0, 60) || "media"}.${ext}`;

const cleanupTemp = async (prefix: string): Promise<void> => {
  const base = path.basename(prefix);
  const dir = path.dirname(prefix);
  try {
    const files = await fs.readdir(dir);
    await Promise.all(
      files
        .filter((f) => f.startsWith(base))
        .map((f) => fs.unlink(path.join(dir, f)).catch(() => undefined)),
    );
  } catch {
    // ignore cleanup errors
  }
};

export async function handleAdminMediaCommand(params: {
  userId: string;
  socket: WASocket;
  jid: string;
  msg: WAMessage;
  text: string;
}): Promise<boolean> {
  const { userId, socket, jid, msg, text } = params;
  const trimmed = text.trim();
  if (!trimmed) return false;

  const now = Date.now();
  cleanExpired(now);

  const normalizedCmd = trimmed
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase();
  const cmdMatch = /^\/(musica|video)(?:\s+([\s\S]+))?$/.exec(normalizedCmd);
  const senderKey = msg.key?.fromMe ? "me" : digitsOnly(msg.key?.participant || jid) || jid;
  const mapKey = `${userId}:${jid}:${senderKey}`;

  if (cmdMatch) {
    if (!isAdminSender(msg)) {
      console.warn(`[AdminMedia] Comando ignorado de remetente não autorizado: ${jid}`);
      return true;
    }

    const mode: MediaMode = cmdMatch[1] === "musica" ? "audio" : "video";
    const query = trimmed.replace(/^\/\S+\s*/, "").trim();
    if (!query) {
      await socket.sendMessage(jid, {
        text: `Usa: /${cmdMatch[1]} <nome ou termo da pesquisa>`,
      });
      return true;
    }

    await socket.sendMessage(jid, {
      text: `A pesquisar ${mode === "audio" ? "música" : "vídeo"} para "${query}"...`,
    });

    try {
      const { stdout } = await execFileAsync(
        "yt-dlp",
        [...getCookieArgs(), "--dump-json", "--no-playlist", "--flat-playlist", `ytsearch5:${query}`],
        { timeout: 30_000, maxBuffer: 10 * 1024 * 1024 },
      );

      const items: SearchItem[] = stdout
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter(Boolean)
        .map((line) => {
          const data = JSON.parse(line) as {
            id?: string;
            title?: string;
            duration?: number;
            webpage_url?: string;
            url?: string;
          };
          const url =
            data.webpage_url ||
            (data.url?.startsWith("http")
              ? data.url
              : data.id
                ? `https://www.youtube.com/watch?v=${data.id}`
                : "");
          return {
            id: data.id || url,
            title: data.title || "Sem título",
            duration: Number(data.duration || 0),
            url,
          };
        })
        .filter((item) => Boolean(item.url))
        .slice(0, 5);

      if (items.length === 0) {
        await socket.sendMessage(jid, { text: "Não encontrei resultados para essa pesquisa." });
        return true;
      }

      pendingSearches.set(mapKey, {
        mode,
        items,
        expiresAt: Date.now() + SEARCH_TTL_MS,
      });

      const list = items
        .map((item, i) => `${i + 1}. ${item.title} (${formatDuration(item.duration)})`)
        .join("\n");
      await socket.sendMessage(jid, {
        text: `Resultados (${mode === "audio" ? "MP3" : "MP4"}):\n${list}\n\nResponde com 1 a ${items.length} em até 5 min.`,
      });
    } catch (err) {
      if (isBotBlockedError(err)) {
        await socket.sendMessage(jid, {
          text: "O YouTube bloqueou o IP do VPS ('Sign in to confirm'). Define YT_DLP_COOKIES_PATH com um ficheiro cookies.txt válido para desbloquear.",
        });
      } else {
        console.error("[AdminMedia] Erro na pesquisa yt-dlp:", err);
        await socket.sendMessage(jid, { text: "Não consegui pesquisar agora. Tenta novamente." });
      }
    }
    return true;
  }

  if (!/^[1-5]$/.test(trimmed)) return false;
  const pending = pendingSearches.get(mapKey);
  if (!pending) return false;
  if (!isAdminSender(msg)) return false;

  const index = Number(trimmed) - 1;
  const choice = pending.items[index];
  if (!choice) return false;

  // mantém pendente até concluir download

  if (choice.duration > MAX_DURATION_SEC) {
    await socket.sendMessage(jid, {
      text: `Esse vídeo tem ${formatDuration(choice.duration)}. O limite máximo é 15 minutos.`,
    });
    return true;
  }

  await socket.sendMessage(jid, {
    text: `A baixar ${pending.mode === "audio" ? "áudio" : "vídeo"}: ${choice.title}...`,
  });

  const tmpBase = path.join("/tmp", `agentx_yt_${randomUUID()}`);
  const cookieArgs = [...getCookieArgs(), "--js-runtimes", "node", "--remote-components", "ejs:github"];

  try {
    const args =
      pending.mode === "audio"
        ? [
            ...cookieArgs,
            "-x",
            "--audio-format",
            "mp3",
            "--audio-quality",
            "128K",
            "--no-playlist",
            "-o",
            `${tmpBase}.%(ext)s`,
            choice.url,
          ]
        : [
            ...cookieArgs,
            "-f",
            "bv*[height<=480][ext=mp4]+ba[ext=m4a]/b[height<=480][ext=mp4]/b[ext=mp4]",
            "--merge-output-format",
            "mp4",
            "--no-playlist",
            "-o",
            `${tmpBase}.%(ext)s`,
            choice.url,
          ];

    await execFileAsync("yt-dlp", args, {
      timeout: 180_000,
      maxBuffer: 10 * 1024 * 1024,
    });

    const ext = pending.mode === "audio" ? "mp3" : "mp4";
    const outFile = `${tmpBase}.${ext}`;
    const buffer = await fs.readFile(outFile);

    if (pending.mode === "audio") {
      await socket.sendMessage(jid, {
        audio: buffer,
        mimetype: "audio/mpeg",
        fileName: safeFileName(choice.title, "mp3"),
      });
    } else {
      await socket.sendMessage(jid, {
        video: buffer,
        mimetype: "video/mp4",
        caption: choice.title,
      });
    }
    pendingSearches.delete(mapKey);
  } catch (err) {
    if (isBotBlockedError(err)) {
      await socket.sendMessage(jid, {
        text: "O YouTube bloqueou o IP do VPS ('Sign in to confirm'). Define YT_DLP_COOKIES_PATH com um ficheiro cookies.txt válido para desbloquear.",
      });
    } else {
      console.error("[AdminMedia] Erro ao baixar mídia:", err);
      await socket.sendMessage(jid, { text: "Falhou o download da mídia. Tenta outro resultado." });
    }
  } finally {
    await cleanupTemp(tmpBase);
  }

  return true;
}
