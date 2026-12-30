const assert = require("node:assert/strict");
const { test } = require("node:test");

const validate = require("../src/middlewares/validateMiddleware");
const messages = require("../src/constants/messages");
const authValidator = require("../src/validators/authValidator");
const userValidator = require("../src/validators/userValidator");

const run = (middleware, req) => {
  const out = { status: null, body: null, nextCalled: false };
  const res = {
    status(code) {
      out.status = code;
      return this;
    },
    json(body) {
      out.body = body;
      return this;
    },
  };
  middleware(req, res, () => {
    out.nextCalled = true;
  });
  return out;
};

test("validateMiddleware returns 400 instead of throwing when req.body is undefined", () => {
  for (const [validator, name] of [
    [authValidator.validateLogin, "validateLogin"],
    [authValidator.validateRegister, "validateRegister"],
    [userValidator.validateChangePassword, "validateChangePassword"],
    [userValidator.validateAddress, "validateAddress"],
  ]) {
    const out = run(validate(validator), { body: undefined });
    assert.equal(out.status, 400, `${name} must reject missing body with 400`);
    assert.equal(out.nextCalled, false, `${name} must not call next`);
    assert.equal(out.body.success, false);
    assert.equal(out.body.message, messages.common.validationFailed);
    assert.ok(Object.keys(out.body.errors).length > 0, `${name} must report field errors`);
  }
});

test("validateMiddleware keeps valid and invalid body behavior", () => {
  const middleware = validate(authValidator.validateLogin);

  const invalid = run(middleware, { body: { email: "nope", password: "" } });
  assert.equal(invalid.status, 400);
  assert.equal(invalid.body.errors.email, messages.validation.emailInvalid);
  assert.equal(invalid.body.errors.password, messages.validation.passwordRequired);
  assert.equal(invalid.nextCalled, false);

  const valid = run(middleware, {
    body: { email: "shopper@samverse.test", password: "Secret123" },
  });
  assert.equal(valid.status, null);
  assert.equal(valid.nextCalled, true);
});
