import crypto from "crypto";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";

const COOKIE_NAME = "gp_google_tokens";
const SECRET = process.env.GOOGLE_TOKEN_SECRET || "";

function getKey() {
  if (!SECRET) throw new Error("GOOGLE_TOKEN_SECRET is not set");
  return crypto.createHash("sha256").update(SECRET).digest();
}

function encrypt(payload) {
  const key = getKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  let enc = cipher.update(JSON.stringify(payload), "utf8", "base64");
  enc += cipher.final("base64");
  const tag = cipher.getAuthTag();
  return `${iv.toString("base64")}.${tag.toString("base64")}.${enc}`;
}

function decrypt(value) {
  if (!value) return null;
  const [ivB64, tagB64, enc] = String(value).split(".");
  if (!ivB64 || !tagB64 || !enc) return null;
  const key = getKey();
  const decipher = crypto.createDecipheriv("aes-256-gcm", key, Buffer.from(ivB64, "base64"));
  decipher.setAuthTag(Buffer.from(tagB64, "base64"));
  let json = decipher.update(enc, "base64", "utf8");
  json += decipher.final("utf8");
  return JSON.parse(json);
}

export function readTokenPayload() {
  const cookieStore = cookies();
  const raw = cookieStore.get(COOKIE_NAME)?.value;
  return decrypt(raw);
}

export function buildAuthCookie(payload) {
  return {
    name: COOKIE_NAME,
    value: encrypt(payload),
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 30
  };
}

export function clearAuthCookie() {
  return {
    name: COOKIE_NAME,
    value: "",
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 0
  };
}

export function withCookie(response, cookie) {
  response.cookies.set(cookie);
  return response;
}

async function refreshAccessToken(payload) {
  if (!payload?.refresh_token) return null;
  const params = new URLSearchParams({
    client_id: process.env.GOOGLE_OAUTH_CLIENT_ID || "",
    client_secret: process.env.GOOGLE_OAUTH_CLIENT_SECRET || "",
    refresh_token: payload.refresh_token,
    grant_type: "refresh_token"
  });
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: params.toString()
  });
  if (!res.ok) return null;
  const data = await res.json();
  return {
    ...payload,
    access_token: data.access_token,
    expires_at: Date.now() + (data.expires_in || 0) * 1000
  };
}

export async function getValidToken() {
  const payload = readTokenPayload();
  if (!payload) return { token: null, cookie: null };
  if (payload.expires_at && payload.expires_at > Date.now() + 60_000) {
    return { token: payload, cookie: null };
  }
  const refreshed = await refreshAccessToken(payload);
  if (!refreshed) return { token: null, cookie: null };
  return { token: refreshed, cookie: buildAuthCookie(refreshed) };
}

export function redirectWithCookie(url, cookie) {
  const res = NextResponse.redirect(url);
  if (cookie) res.cookies.set(cookie);
  return res;
}
