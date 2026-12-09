# Setup blockers

Bootstrap configuration is complete, but the imported application does not currently render or build.

## Verification results

- `figma make verify-bootstrap` succeeded.
- The supervised Vite server starts and responds at `/`, but the browser preview is blank because application modules fail to transform.
- `figma make verify-deploy` reaches `npm run build`, which fails before producing `dist`.
- Deploy preview was explicitly skipped because the same source failures prevent a safe static build.

## Application issues outside setup-only scope

1. `src/components/AwaitingReflectionIndex.tsx` has malformed JSX around line 220: the image attributes and closing tag are present without an opening image element.
2. `src/pages/LogsIndex.tsx` and `src/pages/LogDetail.tsx` import modules under `src/components/logs/`, but that directory and its referenced modules are missing.

Repair these application files, then rerun:

```sh
figma make verify-bootstrap
figma make verify-deploy
```

After the application build succeeds, restore `.figma/make/deploy-preview` with the same static `npm run build` and `figma make deploy-preview --build-dir "dist"` contract, then run `figma make verify-deploy-preview`.
