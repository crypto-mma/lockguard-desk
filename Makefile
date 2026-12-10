.PHONY: test bench verify-chain lint-hygiene

test:
	npm test

bench:
	node bench/bench.mjs

verify-chain:
	node src/cli/verify-chain.js

lint-hygiene:
	@node -e '\
	  const fs = require("node:fs");\
	  const { execSync } = require("node:child_process");\
	  const files = execSync("git ls-files", { encoding: "utf8" }).split("\n").filter(Boolean);\
	  let errors = 0;\
	  for (const f of files) {\
	    if (/\.(png|jpg|jpeg|ico|db)$$/i.test(f)) continue;\
	    const txt = fs.readFileSync(f, "utf8");\
	    if (/\u2014/.test(txt)) {\
	      console.error("HYGIENE FAIL: " + f + " contains em dash (U+2014)");\
	      errors++;\
	    }\
	    if (/ghcr\.io\/(?!crypto-mma\/)/i.test(txt)) {\
	      console.error("HYGIENE FAIL: " + f + " contains unexpected GHCR namespace");\
	      errors++;\
	    }\
	  }\
	  if (errors > 0) process.exit(1);\
	  console.log("Hygiene check passed across " + files.length + " tracked files (0 em dashes, 0 unexpected namespaces).");\
	'
