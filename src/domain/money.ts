import { validation } from "./errors.js";

export const CURRENCY_EXPONENTS: Record<string, number> = {
  PEN: 2,
  USD: 2,
  EUR: 2,
  GBP: 2,
  CHF: 2,
  CAD: 2,
  AUD: 2,
  MXN: 2,
  BRL: 2,
  SEK: 2,
  NOK: 2,
  DKK: 2,
  PLN: 2,
  CZK: 2,
  CNY: 2,
  INR: 2,
  JPY: 0,
  KRW: 0,
  KWD: 3,
  BHD: 3,
  OMR: 3,
};

export function assertAmountMinor(value: number): number {
  if (!Number.isInteger(value) || value <= 0 || value > Number.MAX_SAFE_INTEGER) {
    throw validation("amountMinor must be a positive integer");
  }
  return value;
}

export function assertCurrency(code: string): string {
  if (!/^[A-Z]{3}$/.test(code) || CURRENCY_EXPONENTS[code] === undefined) {
    throw validation("currency must be a known ISO 4217 code");
  }
  return code;
}

export function assertCustomerReference(value: string): string {
  if (value.length < 1 || value.length > 128) {
    throw validation("customerReference must be 1 to 128 characters");
  }
  return value;
}

export function assertIdempotencyKey(value: string): string {
  if (value.length < 1 || value.length > 255) {
    throw validation("Idempotency-Key must be 1 to 255 characters");
  }
  return value;
}

export function requestHash(amountMinor: number): string {
  return JSON.stringify({ amountMinor });
}

export function formatMinor(amountMinor: number, currency: string): string {
  const exp = CURRENCY_EXPONENTS[currency] ?? 2;
  const negative = amountMinor < 0;
  const abs = Math.abs(amountMinor);
  const factor = 10 ** exp;
  const whole = Math.trunc(abs / factor);
  const frac = abs % factor;
  const body = exp === 0 ? String(whole) : `${whole}.${String(frac).padStart(exp, "0")}`;
  return `${negative ? "-" : ""}${body} ${currency}`;
}

export function formatMajor(amountMinor: number, currency: string): string {
  const formatted = formatMinor(amountMinor, currency);
  return formatted.slice(0, formatted.lastIndexOf(" "));
}

export function limitMajorInput(value: string, currency: string): string {
  const exp = CURRENCY_EXPONENTS[currency];
  if (exp === undefined) return "";
  let out = "";
  let frac = -1;
  for (const ch of value) {
    const mark = ch === "," ? "." : ch;
    if (mark >= "0" && mark <= "9") {
      if (frac >= 0 && frac >= exp) continue;
      if (frac >= 0) frac += 1;
      out += mark;
    } else if (mark === "." && frac < 0) {
      if (exp === 0) break;
      frac = 0;
      out += ".";
    }
  }
  return out;
}

export function parseMajor(input: string, currency: string): number {
  const exp = CURRENCY_EXPONENTS[currency];
  if (exp === undefined) throw validation("currency must be a known ISO 4217 code");
  const text = input.trim().replace(",", ".");
  if (!/^\d+(\.\d+)?$/.test(text)) throw validation("Enter a positive amount such as 10.00");
  const [whole, frac = ""] = text.split(".");
  if (frac.length > exp) {
    throw validation(exp === 0 ? `${currency} has no decimal places` : `${currency} allows ${exp} decimal places`);
  }
  const minor = Number(whole) * 10 ** exp + Number(frac.padEnd(exp, "0") || "0");
  return assertAmountMinor(minor);
}
