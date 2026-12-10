const fail = (message, status) => {
  const err = new Error(message);
  err.status = status;
  throw err;
};

// India Post's public directory: no key, HTTPS only, response is a one-item array.
const fromIndiaPost = async (pin) => {
  let res;
  try {
    res = await fetch(`https://api.postalpincode.in/pincode/${pin}`, {
      signal: AbortSignal.timeout(5000),
    });
  } catch {
    fail("Could not reach the PIN directory. Try again.", 502);
  }
  if (!res.ok) fail("Could not reach the PIN directory. Try again.", 502);

  const [data] = await res.json();
  const office = data?.PostOffice?.[0];
  if (data?.Status !== "Success" || !office) fail("That PIN code was not found", 404);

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
    fail("Could not reach the PIN directory. Try again.", 502);
  }
  if (res.status === 404) fail("That PIN code was not found", 404);
  if (!res.ok) fail("Could not reach the PIN directory. Try again.", 502);

  const { data } = await res.json();
  if (!data?.state) fail("That PIN code was not found", 404);

  return {
    pin,
    city: data.region || data.district,
    district: data.district,
    state: data.state,
  };
};

const lookupPin = async (pin) => {
  if (!/^\d{6}$/.test(pin)) fail("PIN code must be 6 digits", 400);

  const known = await fromIndiaPost(pin).catch((err) => {
    // a PIN India Post has answered for needs no second opinion
    if (err.status === 404) throw err;
    return null;
  });
  return known || fromDharun(pin);
};

module.exports = { lookupPin };
