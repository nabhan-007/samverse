const fail = (message, status) => {
  const err = new Error(message);
  err.status = status;
  throw err;
};

// India Post's public directory: no key, HTTPS only, response is a one-item array.
const lookupPin = async (pin) => {
  if (!/^\d{6}$/.test(pin)) fail("PIN code must be 6 digits", 400);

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

module.exports = { lookupPin };
