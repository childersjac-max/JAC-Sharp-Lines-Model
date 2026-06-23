# JAC-Sharp-Lines-Model

## BetMGM balance debug helper

`betmgm-balance-debug.js` is a safer, debug-friendly version of the Puppeteer
snippet. It fixes the main issues that usually prevent the balance from loading:

- grants geolocation permission before setting the CDP geolocation override
- sets auth cookies with an explicit URL, path, and secure attributes
- waits longer for the dynamic balance UI instead of only waiting for
  `domcontentloaded`
- returns page title, body text, console messages, cookie names, checked
  selectors, and a full-page screenshot when the balance selector is not found
- keeps cookie values out of source control

Set your current cookie values as environment variables before running it:

```bash
export VNAUTH='your-vnauth-cookie'
export VNSESSION='your-vnSession-cookie'
```

Then call the default export from your Puppeteer runner:

```js
import getBetMgmBalance from './betmgm-balance-debug.js';

const result = await getBetMgmBalance({ page });
console.log(result);
```

If this still returns `Element did not load in time`, inspect `pageSummary`,
`consoleMessages`, `cookieNames`, and `debugImage`. The most common causes are
expired cookies, a changed balance selector, a geolocation prompt that was not
accepted by the browser context, or an interstitial page before the account UI.

## Caesars balance debug helper

`caesars-balance-debug.js` follows the same pattern for Caesars. The FullStory
URL from the network tab is analytics metadata, not login state, so the helper
parses it for diagnostics but does not treat it as authentication.

Pass actual Caesars cookies and localStorage values separately:

```bash
export CAESARS_COOKIES_JSON='[{"name":"cookie-name","value":"cookie-value","domain":".caesars.com"}]'
export CAESARS_LOCAL_STORAGE_JSON='{"local-storage-key":"local-storage-value"}'
export CAESARS_FULLSTORY_URL='https://rs.fullstory.com/rec/bundle/v2?...'
```

Then call the default export from your Puppeteer runner:

```js
import getCaesarsBalance from './caesars-balance-debug.js';

const result = await getCaesarsBalance({ page });
console.log(result);
```

For n8n, pass the same values in the node `context` or inline function
arguments instead of committing them to source control. If the only data you
have is the FullStory request URL, expect the page to load as logged out; copy
the real Caesars cookies and localStorage entries for `www.caesars.com` from
DevTools instead.
