IMAGE_TAG ?= ghcr.io/crypto-mma/lockguard-desk:v1.1.0

.PHONY: test bench census verify-chain lint-hygiene docker-buildx-local docker-build-multiarch

test:
	npm test

bench:
	node bench/bench.mjs

census:
	node scripts/census-mainnet.mjs

verify-chain:
	node src/cli/verify-chain.js

# Local multi-arch verification build (compiles both linux/amd64 and linux/arm64 without pushing)
docker-buildx-local:
	docker buildx build --platform linux/amd64 -t $(IMAGE_TAG)-amd64 .
	docker buildx build --platform linux/arm64 -t $(IMAGE_TAG)-arm64 .

# Push-ready multi-arch manifest build (requires a docker-container builder: docker buildx create --name multiarch --use)
docker-build-multiarch:
	docker buildx build --platform linux/amd64,linux/arm64 -t $(IMAGE_TAG) --push .

lint-hygiene:
	@node -e '\
	  const fs = require("node:fs");\
	  const path = require("node:path");\
	  const { execSync } = require("node:child_process");\
	  const files = execSync("git ls-files", { encoding: "utf8" }).split("\n").filter(Boolean);\
	  let errors = 0;\
	  const forbiddenPatterns = [\
	    new RegExp(["f","lab","jd"].join("-"), "i"),\
	    new RegExp(["WIN","STRATEGY"].join("_")),\
	    new RegExp("\\b" + ["strat","egy"].join("") + "\\.md\\b"),\
	    new RegExp("\\b" + ["clai","ms"].join("") + "\\.md\\b"),\
	    new RegExp("\\b" + ["ide","as"].join("") + "\\.md\\b"),\
	    new RegExp("\\b" + ["are","na"].join("") + "-[AB]\\.md\\b"),\
	    new RegExp(["super","sw"].join(""), "i"),\
	    /ghcr\.io\/(?!crypto-mma\/)/i,\
	    new RegExp("/" + ["tmp","solohost_validate_api\\.py"].join("/"))\
	  ];\
	  for (const f of files) {\
	    if (/\.(png|jpg|jpeg|ico|db)$$/i.test(f)) continue;\
	    const txt = fs.readFileSync(f, "utf8");\
	    if (/\u2014/.test(txt)) {\
	      console.error("HYGIENE FAIL: " + f + " contains em dash (U+2014)");\
	      errors++;\
	    }\
	    for (const rx of forbiddenPatterns) {\
	      if (rx.test(txt)) {\
	        console.error("HYGIENE FAIL: " + f + " matched forbidden pattern " + rx);\
	        errors++;\
	      }\
	    }\
	  }\
	  const readme = fs.readFileSync("README.md", "utf8");\
	  const linkRx = /\]\(([^)#\s]+)#L(\d+)(?:-L(\d+))?\)/g;\
	  let linkCount = 0;\
	  let m;\
	  while ((m = linkRx.exec(readme)) !== null) {\
	    linkCount++;\
	    const target = m[1];\
	    const startLine = Number(m[2]);\
	    const endLine = m[3] ? Number(m[3]) : startLine;\
	    if (!fs.existsSync(target)) {\
	      console.error("README LINK FAIL: missing file " + target);\
	      errors++;\
	      continue;\
	    }\
	    const totalLines = fs.readFileSync(target, "utf8").split("\n").length;\
	    if (startLine < 1 || endLine < startLine || endLine > totalLines) {\
	      console.error("README LINK FAIL: " + target + "#L" + startLine + "-L" + endLine + " out of bounds (max " + totalLines + ")");\
	      errors++;\
	    }\
	  }\
	  if (errors > 0) process.exit(1);\
	  console.log("Hygiene check passed across " + files.length + " tracked files and " + linkCount + " README line links (0 errors).");\
	'
