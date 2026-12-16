# Deploy the PyPix preview

Use Node 24, the pnpm version in `package.json`, and AWS CLI v2 with `amplifygen3`.
Select the AWS profile for the existing `pypix-nuxt-trial` app in Ohio.
Check that the app appears in the list before deploying.

```sh
export AWS_PROFILE=pypix-trial AWS_REGION=us-east-2
aws amplifygen3 app list
pnpm install --frozen-lockfile
bash scripts/deploy-amplify-preview.sh
```

The script uploads the current contents of tracked files and `amplify.jsonc`.
Stage new source files before deploying. Lunaria needs Git history, so the script
generates the translation report locally. Amplify builds the app on Linux.

The preview uses its own `URL`, `CONTEXT=deploy-preview`, and a private
`NUXT_IMAGE_PROXY_SECRET`. Keep production credentials out of the preview.
Amplify sends SSR logs to CloudWatch even when access logs are off.

## Verify the preview

Use the URL from the CLI's `Visit` line.

```sh
node scripts/check-amplify.ts https://preview-2f5r--pypix-nuxt-trial.amplify.app
```

Open the Requests page in a browser. Check that the search field says
"Search PyPI packages" and the README shows installation instructions.
Search for Flask, select the exact match, and open `pyproject.toml` under **Code**.

The preview disables login. A session check returns 204 without a cookie.
The sign-in endpoint returns 403. Production needs its own OAuth configuration,
session password, and shared storage before sign-in can work.
