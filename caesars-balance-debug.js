const DEFAULT_ORIGIN = 'https://www.caesars.com';
const DEFAULT_ENTRY_URL = DEFAULT_ORIGIN;
const BALANCE_SELECTORS = [
  '[data-testid*="balance" i]',
  '[class*="balance" i]',
  '[aria-label*="balance" i]',
  'button[class*="account" i]',
  '[data-testid*="account" i]',
];

function readJsonValue(name, explicitValue, fallbackValue) {
  if (explicitValue !== undefined) {
    return explicitValue;
  }

  if (typeof process === 'undefined' || !process.env[name]) {
    return fallbackValue;
  }

  try {
    return JSON.parse(process.env[name]);
  } catch (error) {
    throw new Error(`${name} must be valid JSON: ${error.message}`);
  }
}

function readTextValue(name, explicitValue) {
  if (explicitValue !== undefined) {
    return explicitValue;
  }

  return typeof process !== 'undefined' ? process.env[name] : undefined;
}

function parseFullStoryUrl(fullStoryUrl) {
  if (!fullStoryUrl) {
    return null;
  }

  let url;
  try {
    url = new URL(fullStoryUrl);
  } catch (error) {
    throw new Error(`fullStoryUrl is not a valid URL: ${error.message}`);
  }

  return {
    host: url.host,
    orgId: url.searchParams.get('OrgId'),
    userId: url.searchParams.get('UserId'),
    sessionId: url.searchParams.get('SessionId'),
    pageId: url.searchParams.get('PageId'),
    sequence: url.searchParams.get('Seq'),
    clientTime: url.searchParams.get('ClientTime'),
  };
}

function normalizeStorageEntries(localStorageData) {
  if (!localStorageData) {
    return [];
  }

  if (Array.isArray(localStorageData)) {
    return localStorageData.map((entry) => {
      if (Array.isArray(entry)) {
        return [entry[0], entry[1]];
      }

      return [entry.key ?? entry.name, entry.value];
    });
  }

  return Object.entries(localStorageData);
}

function normalizeCookieEntries(cookies) {
  if (!cookies) {
    return [];
  }

  if (Array.isArray(cookies)) {
    return cookies;
  }

  return Object.entries(cookies).map(([name, value]) => ({
    name,
    value,
  }));
}

function normalizeCookie(cookie, origin) {
  if (!cookie.name || cookie.value === undefined) {
    throw new Error('Each cookie must include a name and value.');
  }

  const normalized = {
    name: cookie.name,
    value: String(cookie.value),
    url: cookie.url ?? origin,
    path: cookie.path ?? '/',
    secure: cookie.secure ?? true,
  };

  if (cookie.domain) {
    normalized.domain = cookie.domain;
  }

  if (cookie.httpOnly !== undefined) {
    normalized.httpOnly = cookie.httpOnly;
  }

  if (cookie.sameSite) {
    normalized.sameSite = cookie.sameSite;
  }

  if (cookie.expires) {
    normalized.expires =
      typeof cookie.expires === 'number'
        ? cookie.expires
        : Math.floor(new Date(cookie.expires).getTime() / 1000);
  }

  return normalized;
}

async function setCookies(page, cookies, origin) {
  const cookieEntries = normalizeCookieEntries(cookies);
  if (!cookieEntries.length) {
    return;
  }

  const normalizedCookies = cookieEntries.map((cookie) => normalizeCookie(cookie, origin));

  if (typeof page.setCookie === 'function') {
    await page.setCookie(...normalizedCookies);
    return;
  }

  const context = typeof page.browserContext === 'function' ? page.browserContext() : null;
  if (context && typeof context.setCookie === 'function') {
    await context.setCookie(...normalizedCookies);
    return;
  }

  throw new Error('This Puppeteer version does not expose page.setCookie() or browserContext().setCookie().');
}

async function allowGeolocation(page, origin) {
  const context = typeof page.browserContext === 'function' ? page.browserContext() : null;
  if (context && typeof context.overridePermissions === 'function') {
    await context.overridePermissions(origin, ['geolocation']);
  }
}

async function setGeolocation(page, origin, { latitude, longitude, accuracy }) {
  await allowGeolocation(page, origin);

  const client = await page.target().createCDPSession();
  await client.send('Emulation.setGeolocationOverride', {
    latitude,
    longitude,
    accuracy,
  });
}

async function seedLocalStorage(page, storageEntries) {
  if (!storageEntries.length) {
    return;
  }

  await page.evaluateOnNewDocument((entries) => {
    for (const [key, value] of entries) {
      if (key) {
        window.localStorage.setItem(key, String(value));
      }
    }
  }, storageEntries);
}

async function getCookieNames(page, origin) {
  if (typeof page.cookies !== 'function') {
    return [];
  }

  const cookies = await page.cookies(origin);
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
  url = readTextValue('CAESARS_URL', DEFAULT_ENTRY_URL),
  origin = readTextValue('CAESARS_ORIGIN', DEFAULT_ORIGIN),
  cookies = readJsonValue('CAESARS_COOKIES_JSON', undefined, []),
  localStorageData = readJsonValue('CAESARS_LOCAL_STORAGE_JSON', undefined, {}),
  fullStoryUrl = readTextValue('CAESARS_FULLSTORY_URL'),
  latitude = 35.227085,
  longitude = -80.843124,
  accuracy = 100,
  timeout = 45000,
} = {}) {
  if (!page) {
    throw new Error('Missing Puppeteer page.');
  }

  const fullStoryData = parseFullStoryUrl(fullStoryUrl);
  const localStorageEntries = normalizeStorageEntries(localStorageData);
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

  await setGeolocation(page, origin, { latitude, longitude, accuracy });
  await page.setUserAgent(
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
  );
  await page.setViewport({ width: 1920, height: 1080 });
  await seedLocalStorage(page, localStorageEntries);
  await setCookies(page, cookies, origin);

  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30000 });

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
      cookieNames: await getCookieNames(page, origin),
      localStorageKeys: localStorageEntries.map(([key]) => key),
      fullStoryData,
    };
  } catch (error) {
    const [screenshot, pageSummary, cookieNames] = await Promise.all([
      page.screenshot({ encoding: 'base64', fullPage: true }),
      getPageSummary(page).catch((summaryError) => ({ summaryError: summaryError.message })),
      getCookieNames(page, origin).catch(() => []),
    ]);

    return {
      balance: 'Element did not load in time',
      finalUrl: page.url(),
      error: error.message,
      cookieNames,
      localStorageKeys: localStorageEntries.map(([key]) => key),
      fullStoryData,
      pageSummary,
      consoleMessages,
      checkedSelectors: BALANCE_SELECTORS,
      debugImage: `data:image/png;base64,${screenshot}`,
    };
  }
}
