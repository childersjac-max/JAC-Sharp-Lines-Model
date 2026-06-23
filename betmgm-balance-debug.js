const ORIGIN = 'https://www.nc.betmgm.com';
const BALANCE_SELECTORS = [
  '.user-balance',
  '[data-testid*="balance" i]',
  '[class*="balance" i]',
  '[aria-label*="balance" i]',
];

function readRequiredValue(name, explicitValue) {
  const value = explicitValue ?? (typeof process !== 'undefined' ? process.env[name] : undefined);
  if (!value) {
    throw new Error(`Missing ${name}. Pass it to the function or set the ${name} environment variable.`);
  }
  return value;
}

async function setSessionCookies(page, { vnauth, vnSession }) {
  const cookies = [
    {
      name: 'vnauth',
      value: vnauth,
      url: ORIGIN,
      domain: '.nc.betmgm.com',
      path: '/',
      secure: true,
    },
    {
      name: 'vnSession',
      value: vnSession,
      url: ORIGIN,
      domain: '.nc.betmgm.com',
      path: '/',
      secure: true,
    },
  ];

  if (typeof page.setCookie === 'function') {
    await page.setCookie(...cookies);
    return;
  }

  const context = typeof page.browserContext === 'function' ? page.browserContext() : null;
  if (context && typeof context.setCookie === 'function') {
    await context.setCookie(...cookies);
    return;
  }

  throw new Error('This Puppeteer version does not expose page.setCookie() or browserContext().setCookie().');
}

async function allowGeolocation(page) {
  const context = typeof page.browserContext === 'function' ? page.browserContext() : null;
  if (context && typeof context.overridePermissions === 'function') {
    await context.overridePermissions(ORIGIN, ['geolocation']);
  }
}

async function setGeolocation(page, { latitude, longitude, accuracy }) {
  await allowGeolocation(page);

  const client = await page.target().createCDPSession();
  await client.send('Emulation.setGeolocationOverride', {
    latitude,
    longitude,
    accuracy,
  });
}

async function getCookieNames(page) {
  if (typeof page.cookies !== 'function') {
    return [];
  }

  const cookies = await page.cookies(ORIGIN);
  return cookies.map((cookie) => cookie.name);
}

async function getPageSummary(page) {
  return page.evaluate(() => ({
    title: document.title,
    bodyText: document.body?.innerText?.replace(/\s+/g, ' ').slice(0, 1000) ?? '',
  }));
}

export default async function ({
  page,
  vnauth,
  vnSession,
  latitude = 35.227085,
  longitude = -80.843124,
  accuracy = 100,
  timeout = 45000,
} = {}) {
  if (!page) {
    throw new Error('Missing Puppeteer page.');
  }

  const consoleMessages = [];
  page.on('console', (message) => {
    consoleMessages.push(`${message.type()}: ${message.text()}`);
    if (consoleMessages.length > 50) {
      consoleMessages.shift();
    }
  });

  page.on('pageerror', (error) => {
    consoleMessages.push(`pageerror: ${error.message}`);
  });

  await setGeolocation(page, { latitude, longitude, accuracy });
  await page.setUserAgent(
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
  );
  await page.setViewport({ width: 1920, height: 1080 });

  await setSessionCookies(page, {
    vnauth: readRequiredValue('VNAUTH', vnauth),
    vnSession: readRequiredValue('VNSESSION', vnSession),
  });

  await page.goto(ORIGIN, { waitUntil: 'domcontentloaded', timeout: 30000 });

  if (typeof page.waitForNetworkIdle === 'function') {
    await page.waitForNetworkIdle({ idleTime: 1000, timeout: 15000 }).catch(() => {});
  }

  try {
    await page.waitForFunction(
      (selectors) =>
        selectors.some((selector) => {
          const element = document.querySelector(selector);
          return element && element.textContent && element.textContent.trim().length > 0;
        }),
      { timeout, polling: 'mutation' },
      BALANCE_SELECTORS,
    );

    const accountBalance = await page.evaluate((selectors) => {
      for (const selector of selectors) {
        const element = document.querySelector(selector);
        const text = element?.textContent?.trim();
        if (text) {
          return text;
        }
      }
      return null;
    }, BALANCE_SELECTORS);

    return {
      balance: accountBalance,
      finalUrl: page.url(),
      cookieNames: await getCookieNames(page),
    };
  } catch (error) {
    const [screenshot, pageSummary, cookieNames] = await Promise.all([
      page.screenshot({ encoding: 'base64', fullPage: true }),
      getPageSummary(page).catch((summaryError) => ({ summaryError: summaryError.message })),
      getCookieNames(page).catch(() => []),
    ]);

    return {
      balance: 'Element did not load in time',
      finalUrl: page.url(),
      error: error.message,
      cookieNames,
      pageSummary,
      consoleMessages,
      checkedSelectors: BALANCE_SELECTORS,
      debugImage: `data:image/png;base64,${screenshot}`,
    };
  }
}
