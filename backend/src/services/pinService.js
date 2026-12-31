const {
  BAD_GATEWAY,
  BAD_REQUEST,
  NOT_FOUND,
} = require("../constants/httpStatus");
const messages = require("../constants/messages");

const fail = (message, status) => {
  const err = new Error(message);
  err.status = status;
  throw err;
};

const POSITIVE_TTL_MS = 24 * 60 * 60 * 1000;
const NEGATIVE_TTL_MS = 5 * 60 * 1000;
const MAX_CACHE_ENTRIES = 500;
const cache = new Map();
const inflight = new Map();

const remember = (pin, value, ttlMs) => {
  if (cache.has(pin)) cache.delete(pin);
  cache.set(pin, { value, expiresAt: Date.now() + ttlMs });
  while (cache.size > MAX_CACHE_ENTRIES) {
    cache.delete(cache.keys().next().value);
  }
};

const recall = (pin) => {
  const entry = cache.get(pin);
  if (!entry) return undefined;
  if (entry.expiresAt <= Date.now()) {
    cache.delete(pin);
    return undefined;
  }
  cache.delete(pin);
  cache.set(pin, entry);
  return entry.value;
};

// India Post's public directory: no key, HTTPS only, response is a one-item array.
const fromIndiaPost = async (pin) => {
  let res;
  try {
    res = await fetch(`https://api.postalpincode.in/pincode/${pin}`, {
      signal: AbortSignal.timeout(5000),
    });
  } catch {
    fail(messages.pin.directoryUnreachable, BAD_GATEWAY);
  }
  if (!res.ok) fail(messages.pin.directoryUnreachable, BAD_GATEWAY);

  const [data] = await res.json();
  const office = data?.PostOffice?.[0];
  if (data?.Status !== "Success" || !office) fail(messages.pin.notFound, NOT_FOUND);

  return {
    pin,
    city: office.Region || office.District,
    district: office.District,
    state: office.State,
  };
};

// Keyless mirror with coordinates. A small third-party service, so it is only
// asked when India Post itself is down - never as the first call.
const fromDharun = async (pin) => {
  let res;
  try {
    res = await fetch(`https://api.dharun.dev/v1/pincode/${pin}`, {
      signal: AbortSignal.timeout(5000),
    });
  } catch {
    fail(messages.pin.directoryUnreachable, BAD_GATEWAY);
  }
  if (res.status === NOT_FOUND) fail(messages.pin.notFound, NOT_FOUND);
  if (!res.ok) fail(messages.pin.directoryUnreachable, BAD_GATEWAY);

  const { data } = await res.json();
  if (!data?.state) fail(messages.pin.notFound, NOT_FOUND);

  return {
    pin,
    city: data.region || data.district,
    district: data.district,
    state: data.state,
  };
};

const lookupPin = async (pin) => {
  if (!/^\d{6}$/.test(pin)) fail(messages.validation.pinSixDigits, BAD_REQUEST);

  const cached = recall(pin);
  if (cached !== undefined) {
    if (cached) return cached;
    fail(messages.pin.notFound, NOT_FOUND);
  }

  if (inflight.has(pin)) return inflight.get(pin);

  const request = (async () => {
    const known = await fromIndiaPost(pin).catch((err) => {
      // a PIN India Post has answered for needs no second opinion
      if (err.status === NOT_FOUND) throw err;
      return null;
    });
    return known || fromDharun(pin);
  })()
    .then((value) => {
      remember(pin, value, POSITIVE_TTL_MS);
      return value;
    })
    .catch((err) => {
      if (err.status === NOT_FOUND) remember(pin, null, NEGATIVE_TTL_MS);
      throw err;
    })
    .finally(() => {
      inflight.delete(pin);
    });

  inflight.set(pin, request);
  return request;
};

module.exports = { lookupPin };
