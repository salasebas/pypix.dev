# Deploy the PyPix preview

Use Node 24, the pnpm version in `package.json`, and AWS CLI v2 with `amplifygen3`.
Select the AWS profile for the existing `pypix` app in Ohio.
Check that the app appears in the list before deploying.

```sh
export AWS_PROFILE=pypix-trial AWS_REGION=us-east-2
aws amplifygen3 app list
pnpm install --frozen-lockfile
bash scripts/deploy-amplify-preview.sh
```

The script uploads tracked files. Stage new files before deploying. Amplify builds
the app and generates the translation report from the locale dictionaries.

The preview uses its own `URL`, `CONTEXT=preview`, and a private
`NUXT_IMAGE_PROXY_SECRET`. Keep production credentials out of the preview.
Amplify sends SSR logs to CloudWatch even when access logs are off.

## Verify the preview

Use the URL from the CLI's `Visit` line.

```sh
node scripts/check-amplify.ts https://preview-f2lc--pypix.amplify.app
```

Open the Requests page in a browser. Check that the search field says
"Search PyPI packages" and the README shows installation instructions.
Search for Flask, select the exact match, and open `pyproject.toml` under **Code**.

Check the browser network log for requests to `/api/auth/`. There should be none.
The smoke check rejects session cookies on public responses.

After deploying the version that removes sign-in, remove `NUXT_LOGIN_DISABLED`
from each updated environment. Keep the flag on environments running older builds.
Leave the image signing secret and shared cache settings in place.
