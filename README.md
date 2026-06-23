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
