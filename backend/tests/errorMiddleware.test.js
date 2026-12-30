const assert = require("node:assert/strict");
const { test } = require("node:test");

const errorHandler = require("../src/middlewares/errorMiddleware");

const run = (err) => {
  const res = {
    statusCode: 0,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    },
  };
  errorHandler(err, {}, res, () => {});
  return res;
};

test("a 500 never sends driver or stack text to the browser", () => {
  const raw = "0C0C0000:error:0A000438:SSL routines::ssl3_read_bytes:tlsv1 alert internal error";
  const res = run(Object.assign(new Error(raw), { status: 500 }));

  assert.equal(res.statusCode, 500);
  assert.equal(res.body.message, "Something went wrong on our side. Please try again.");
  assert.ok(!res.body.message.includes("SSL"));
});

test("a 4xx keeps the message the app wrote", () => {
  const res = run(
    Object.assign(new Error("Cannot move this order from Placed to Delivered."), {
      status: 400,
    }),
  );

  assert.equal(res.statusCode, 400);
  assert.equal(res.body.message, "Cannot move this order from Placed to Delivered.");
});

test("PRODUCT_UNAVAILABLE keeps its code", () => {
  const res = run(
    Object.assign(new Error("Galaxy S24 Ultra is not available"), {
      status: 409,
      code: "PRODUCT_UNAVAILABLE",
    }),
  );

  assert.equal(res.statusCode, 409);
  assert.equal(res.body.code, "PRODUCT_UNAVAILABLE");
});

test("ACCOUNT_BLOCKED keeps its code", () => {
  const res = run(
    Object.assign(new Error("Account blocked"), {
      status: 403,
      code: "ACCOUNT_BLOCKED",
    }),
  );

  assert.equal(res.statusCode, 403);
  assert.equal(res.body.code, "ACCOUNT_BLOCKED");
});
