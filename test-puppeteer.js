const puppeteer = require('puppeteer-core');

async function test() {
  console.log('Testing Puppeteer on Termux / Android...');
  const executablePath = '/data/data/com.termux/files/usr/bin/chromium-browser';

  console.log(`Using Chromium executable: ${executablePath}`);

  let browser;
  try {
    browser = await puppeteer.launch({
      executablePath,
      headless: true,
      args: [
        '--no-sandbox',
        '--disable-setuid-sandbox',
        '--disable-dev-shm-usage',
        '--disable-gpu',
        '--single-process',
        '--no-zygote'
      ]
    });

    console.log('Browser launched successfully!');
    const page = await browser.newPage();

    console.log('Navigating to example.com...');
    await page.goto('https://example.com', { waitUntil: 'domcontentloaded', timeout: 30000 });

    const title = await page.title();
    console.log(`Page title: "${title}"`);

    const heading = await page.$eval('h1', el => el.textContent.trim());
    console.log(`H1 content: "${heading}"`);

    await page.screenshot({ path: 'example_screenshot.png' });
    console.log('Screenshot saved to example_screenshot.png');

    console.log('SUCCESS: Puppeteer is fully working!');
  } catch (err) {
    console.error('Error during Puppeteer execution:', err);
    process.exitCode = 1;
  } finally {
    if (browser) {
      await browser.close();
      console.log('Browser closed.');
    }
  }
}

test();
