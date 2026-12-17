// Same rules as public.nickname_is_valid in the DB (the DB is the final check).
export const NICKNAME_MAX = 30;

export type NicknameError = "nicknameChars" | "nicknameShort" | "nicknameDots" | "nicknameBanned";

// Swear words: banned when they are a whole part of the nickname (parts split by ".", "_" and digits),
// so "hui123" and "big.ass" are banned while "nazira" and "classic" are fine.
const BANNED = new Set([
  "hui", "huy", "xui", "xuy", "huesos", "hueb", "pizd", "pizdec", "ebat", "eban", "ebal", "ebis",
  "yobt", "yoba", "blyad", "blyat", "blat", "mudak", "mudil", "gandon", "gondon", "pidor", "pidar",
  "pidr", "zalup", "dolboeb", "dolboyeb", "uebok", "uebis", "ublyudok", "shlyux", "shlyuh", "govno",
  "drochil", "ssuka", "suchka", "zhopa", "jopa", "mraz", "suka", "suk", "xer", "ebu", "siktir",
  "sigtir", "kotak", "kotag", "qotaq", "kanshyk", "qanshyq", "qansiq", "jalap", "zhalap", "shoshka",
  "qotagym", "kotagym", "sik", "sig", "kot", "qot", "fuck", "fuk", "fck", "shit", "bitch", "cunt",
  "dick", "cock", "pussy", "asshole", "whore", "slut", "bastard", "nigger", "nigga", "faggot",
  "retard", "rapist", "hitler", "nazi", "porn", "sex", "ass", "tit", "tits", "fag", "cum", "anal",
  "qotak", "kotaq", "siski", "pizda", "pizde", "ebic", "blya", "condom", "mudac", "mudack",
  "zalupa", "dollbaeb", "dollboeb", "dolbaeb", "dolbayeb", "dollbayeb", "uebic", "gavno", "gavnoed",
  "drochill", "her", "niger", "niga", "porno", "cex", "virgin", "huilo", "huila", "huinya",
  "huynya", "nahui", "nahuy", "pohui", "pohuy", "xyi", "xyu", "hyi", "pizdets", "pizdez", "pisda",
  "pizdabol", "pzdc", "eblan", "ebanat", "ebanko", "zaebal", "zaebis", "ueban", "yeban", "yebat",
  "bliad", "bljad", "blyadina", "mudila", "mudlo", "pidoras", "pidaras", "pederast", "pedik",
  "pidrila", "shluha", "shlyuha", "shalava", "prostitutka", "govnyuk", "syka", "cyka", "suchara",
  "zopa", "churka", "chernozhopy", "hach", "zhid", "jid", "hohol", "katsap", "kacap", "sigeyin",
  "sigem", "sheshen", "anasyn", "ananyn", "amyna", "amyn", "amjalap", "kotakbas", "qotaqbas",
  "fucker", "fucking", "motherfucker", "bullshit", "dickhead", "prick", "twat", "wanker", "boobs",
  "boob", "penis", "vagina", "dildo", "horny", "nude", "nudes", "xxx", "milf", "hentai", "blowjob",
  "handjob", "anus", "pedo", "pedophile", "incest", "rape", "kkk", "isis", "terrorist"
]);

export function nicknameError(nickname: string): NicknameError | null {
  if (!/^[a-z0-9._]*$/.test(nickname)) return "nicknameChars";
  if (nickname.length < 3) return "nicknameShort";
  if (/^[._]|[._]$|[._]{2}/.test(nickname)) return "nicknameDots";
  if (nickname.split(/[._0-9]+/).some((part) => BANNED.has(part))) return "nicknameBanned";
  return null;
}

/** "Асель  Жумабаева" → "Асель Ж."; one word stays whole. */
export function shortPersonName(name: string) {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length < 2) return words[0] ?? "";
  return `${words[0]} ${words[words.length - 1].charAt(0)}.`;
}

/** Letter for the round badge: name first, then nickname. */
export const buyerInitial = (name?: string | null, nickname?: string | null) =>
  ((name || "").trim() || nickname || "?").charAt(0).toUpperCase();
