import { execFileSync } from "node:child_process";

// Best effort: the next run reseeds anyway, so a teardown failure must not
// hide the test result that matters.
export default function globalTeardown() {
  try {
    execFileSync(
      process.execPath,
      ["--env-file=tests/e2e.env", "src/utils/seedE2E.js", "--clean"],
      { cwd: "backend", stdio: "inherit" },
    );
  } catch (err) {
    console.warn(`e2e teardown skipped: ${err.message}`);
  }
}
