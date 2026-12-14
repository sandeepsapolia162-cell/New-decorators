# Sepolia Decorators: beginner setup guide for Windows

This project keeps the original site as normal static HTML. D1 stores the gallery entries and new uploads. The existing image files stay in the repository; the seed file does not copy them into D1.

## What is in the site

The pages are Home, About, Services, Decoration, Catering, Portfolio, Liked Designs, Contact, and Admin. The portfolio HTML contains **132 image cards** (the previous count of 266 counted both the card and its `<img>` line), with **88 distinct image paths** used by those cards. The `images` folder has 96 files in total, including decorative assets. The import creates 132 ordered records, reusing each static URL where that photo repeats. The generated `seed-media.sql` is about 44 KB and does not store image bytes.

The Home page keeps its three-photo featured row and has a separate featured-videos section. Videos appear in the Video Gallery on Portfolio and do not appear in the All photo view. Photos can be pinned to the top of their category and the All view. The Decoration page keeps its four existing text sections and uses visible photos from the corresponding categories when the API responds. Catering has a menu PDF and a hero background, not an image gallery, so it stays static. Services has text and service cards, not a photo gallery, so it stays static. Liked Designs is a visitor's browser-local list, so it remains local and personalized rather than becoming a shared admin gallery. About and Contact have no managed gallery.

The existing theme, business copy, contact details, and photos remain unchanged. One broken portfolio image reference was corrected from `canopy1.` to the existing `canopy1.png` file.

## Before you start

1. Install **GitHub Desktop** from [desktop.github.com](https://desktop.github.com/) and sign in (or create a free GitHub account).
2. Install **Node.js LTS** from [nodejs.org](https://nodejs.org/) if `node` is not already installed. Restart PowerShell after installing it.
3. Open PowerShell: click **Start**, type **PowerShell**, and open **Windows PowerShell**.
4. Go to the project folder by copying this command and pressing **Enter**:

   ```powershell
   Set-Location "C:\Users\NAMAN\OneDrive\Documents\SEPOLIA DECORATORS"
   ```

   If Windows says the path cannot be found, open the project folder in File Explorer, click the address bar, copy the folder path, and replace the path between the quotes.

## 1. Publish the project with GitHub Desktop

1. In GitHub Desktop click **File → Add Local Repository…**.
2. Click **Choose…**, select `C:\Users\NAMAN\OneDrive\Documents\SEPOLIA DECORATORS`, then click **Add repository**.
3. If GitHub Desktop says **“This directory does not appear to be a Git repository”**, click **Create a repository** in that message. Name it `sepolia-decorators`; keep the local path set to this folder; click **Create repository**.
4. In the lower-left **Summary** box type `Prepare Cloudflare Pages site` and click **Commit to main**.
5. Click **Publish repository** near the top. Choose Private or Public, then click **Publish repository** again.

The project ignores Wrangler's local test database using `.gitignore`, so that local database is not published.

## 2. Connect GitHub to Cloudflare Pages

1. Sign in at [dash.cloudflare.com](https://dash.cloudflare.com/) or create a free account.
2. Open **Workers & Pages → Create application → Pages → Connect to Git**. Approve the GitHub connection and choose the `sepolia-decorators` repository.
3. Set **Framework preset** to **None**. Leave **Build command** empty. Set **Build output directory** to `.` (a single period). Keep the root directory blank. Click **Save and Deploy**.
4. Wait until Cloudflare shows the deployment as **Success**. Open the `*.pages.dev` link it gives you.

If it says **“Build output directory not found”**, edit the Pages project build settings and set the output directory to `.`. If the deployment says **“Build failed”**, open the failed deployment and copy the first red error line; commonly the wrong repository branch or a missing output directory was selected.

## 3. Create D1 and connect it to Pages

1. In Cloudflare open **Workers & Pages → D1 SQL Database → Create database**.
2. Name it `sepolia-decorators`, then click **Create**.
3. Copy the database ID shown on its overview page.
4. In File Explorer open `wrangler.toml` in Notepad. Replace `REPLACE_WITH_D1_DATABASE_ID` with the copied ID. Do not remove the quotation marks if Cloudflare shows them in the file. Save the file.
5. Return to GitHub Desktop. The file appears under **Changes**. Type `Connect D1 database` in **Summary**, click **Commit to main**, then click **Push origin**. Wait for Pages to deploy again.
6. Back in Cloudflare open **Workers & Pages → D1 SQL Database → sepolia-decorators → Console**. You can paste the contents of `schema.sql` into the console and click **Execute**.

   Or use PowerShell. In the project folder run:

   ```powershell
   npx.cmd wrangler d1 execute sepolia-decorators --remote --file=schema.sql
   ```

   If you already ran an older `schema.sql` before the first-admin setup failed, run this one-time update as well (there is no admin account to preserve):

   ```powershell
   npx.cmd wrangler d1 execute sepolia-decorators --remote --file=migrations/0002-password-iterations.sql
   ```

   Do not run that migration twice; SQLite will report that `password_iterations` already exists if the update has already been applied.

   The first time, Wrangler may ask to install; type `y` and press **Enter**. If PowerShell says **“npx is not recognized”**, close PowerShell, install Node.js LTS, reopen PowerShell, and repeat. If it says **“Authentication error”**, run `npx.cmd wrangler login`, approve the browser page, then repeat the database command. If it says **“Database not found”**, check the spelling and confirm you created the database in this Cloudflare account.

7. Bind it to Pages: open **Workers & Pages → your Pages project → Settings → Functions → D1 database bindings → Add binding**. Enter `DB` as the variable name, select `sepolia-decorators`, click **Save**, then redeploy if Cloudflare asks.

### Existing D1 database update

The production D1 database configured in `wrangler.toml` has already received the photo-pinning migration. Do not run it there again. Any other existing D1 database should apply the migration once after deploying these changes. New databases already get this column from `schema.sql` and should skip this migration.

Paste `migrations/0003-media-pinning.sql` into the D1 Console and execute it, or run:

```powershell
npx.cmd wrangler d1 execute sepolia-decorators --remote --file=migrations/0003-media-pinning.sql
```

Do not run the migration twice; D1 will report that `is_pinned` already exists.

## 4. Import the static gallery references

1. In PowerShell, make sure the current folder is the project folder (use the `Set-Location` command above), then run:

   ```powershell
   node scripts/seed-media.mjs
   ```

   It prints how many placements and unique image paths it found, then creates or refreshes `seed-media.sql` in this folder. The SQL contains reference rows only.

2. In Cloudflare's D1 **Console**, open the database and paste the contents of `seed-media.sql`, then click **Execute**.

   Or run:

   ```powershell
   npx.cmd wrangler d1 execute sepolia-decorators --remote --file=seed-media.sql
   ```

   The generated statements use stable IDs and `INSERT OR IGNORE`; you can rerun the import without duplicating the existing placements. If the Console reports **“no such table: categories”**, run `schema.sql` first. If the Console says **“CHECK constraint failed”**, the schema was not updated to the version in this project; confirm its `media.source` check includes `static`, and use a newly created empty D1 database before the first public launch.

## 5. Add the setup secret and create your admin

1. In Cloudflare open **Workers & Pages → your Pages project → Settings → Variables and Secrets** (in some dashboard layouts this is under **Settings → Functions → Variables and Secrets**).
2. Click **Add**, choose **Secret**, enter the name `SETUP_KEY`, and enter a long random phrase as its value. Save it for this one setup step and keep it private.
3. Redeploy the Pages project so the secret is available to Functions.
4. Open `https://YOUR-PROJECT.pages.dev/admin/setup` (replace `YOUR-PROJECT` with the project name). Enter the same setup key, your email, and a password of at least 12 characters. Click **Create administrator**.
5. Open `https://YOUR-PROJECT.pages.dev/admin` and sign in. The first-admin setup endpoint disables itself after an administrator is created.

If setup says **“Invalid setup key”**, check that the secret name is exactly `SETUP_KEY`, paste the same value, and confirm the latest Pages deployment includes the secret. If login says **“No such table”**, run the schema command again against the database bound as `DB`.

## 6. Test before touching the domain

Keep Netlify and the current domain live. Test the Pages preview first:

1. Visit Home, Decoration, Catering, Services, Portfolio, and Liked Designs on desktop and phone-sized browser windows.
2. Sign in at `/admin`. Upload an image and confirm it becomes WebP. Edit its title and alt text, hide/show it, reorder it, and delete the test upload.
3. Add a YouTube or Vimeo link, then open it from the public portfolio. To try a local upload, choose a common video file; the browser converts it to WebM before upload. Check playback and seeking in Video Gallery.
4. Add an editor and confirm it cannot add/remove/reset users or delete categories.
5. Download a ZIP backup and restore that ZIP. The restore adds missing records and skips matching IDs; it does not erase existing content.
6. Confirm that the static portfolio still appears if the dynamic API is unavailable. The original cards are present in the HTML and the enhancement script leaves them in place when its API request fails.

The site includes a PowerShell API smoke test for local use. To run it, first start a local preview from the project folder:

```powershell
npx.cmd wrangler pages dev . --ip 127.0.0.1 --port 8788 --binding SETUP_KEY=local-test-key --persist-to .wrangler/state
```

Keep that PowerShell window open. Open a second PowerShell window, go to the project folder, and run:

```powershell
.\scripts\verify-local.ps1
```

The script creates test records in Wrangler's **local** D1 database only. It uses fake test accounts and must not be run with `--remote`. Expected output begins with `PASS:` for each check. Stop the preview with **Ctrl+C** in its window.

## 7. Switch your custom domain with minimal interruption

Do not delete the Netlify site or its DNS records until the new Pages preview works and your custom domain is active on Cloudflare.

### Option A: keep your current DNS provider (try this first)

This is simplest if your current provider supports a root-domain **ALIAS**, **ANAME**, or **CNAME flattening** record.

1. In Cloudflare Pages open **your project → Custom domains → Set up a custom domain**. Add your `www` hostname and the root domain.
2. At your existing DNS provider, add the exact `www` CNAME target Cloudflare shows (usually the project’s `pages.dev` host). For the root domain, use the provider's ALIAS/ANAME/flattening record pointed to that same Pages host.
3. Keep the Netlify deployment online while DNS updates. Wait for Pages to show the custom domain as **Active** and check both HTTPS URLs.
4. In Cloudflare add a redirect rule so either the root or `www` address redirects to the one you choose as canonical. Remove old Netlify website records only after both addresses work.

If the current DNS provider says **“CNAME not allowed at root”** and has no ALIAS/ANAME/flattening option, use Option B for the root domain. Email-related MX/TXT records must be copied before changing nameservers.

### Option B: move DNS nameservers to Cloudflare

1. Add your domain to the Cloudflare account and let Cloudflare scan existing DNS records.
2. Compare the scanned records with your current provider. Copy every needed record, especially mail records, before changing anything.
3. At your domain registrar choose **Change nameservers** and paste the two Cloudflare nameservers shown on the Cloudflare overview page.
4. Wait for Cloudflare to report the domain **Active**. Add the root and `www` hostnames in Pages **Custom domains**, then set the redirect between them.
5. Keep Netlify active until Pages reports HTTPS active and the root and `www` both load correctly. Then remove only the old Netlify website records.

DNS changes can take time to spread. During that time some visitors may still reach Netlify while others reach Pages; keeping both sites live prevents an outage.

## How to use the dashboard

Open `/admin` on the Pages site. Press **U** for Upload studio or **/** to search. The question mark opens the studio guide.

1. In **Upload studio**, drop photos or videos and check the category and publishing status shown on each file. Change the queue controls to set shared defaults before adjusting individual files. Turn off **Publish on upload** to start with hidden items.
2. Choose **Edit photo** or **Edit video**. Drag over the preview to crop or use a fixed ratio. Rotate, flip, adjust colors and compare against the original. For a video, set the start and end in seconds or pause playback and use **Start here** and **End here**. Check mute and compression settings.
3. Set title, caption, alt text and placement in the editor. Choose **Apply to queue**, then **Upload all**. Applied edits stay in this tab until upload. Keep the page open until transfers finish. If one file fails, retry it from the queue.
4. In **Media library**, open an item to change details, download it or replace its file. Download a copy before overwriting a file. The status button, star and pin save immediately. The star features a published item on the home page. The pin moves a photo to the top of its group.
5. Select **Portfolio order** to drag the dotted handle or press it to enter a position within the pinned or unpinned group. Select items by checkbox for batch actions. **Select page** affects only the current page. The selection bar can extend selection to all matching results up to 500 items.
6. **Trash** keeps removed items until permanent deletion. Restoring returns them to the library as hidden. Trash uses storage. Removing a static photo from the library leaves the original website file in place.
7. Administrators manage **Categories** and **Team access**. Move items out of a category before deleting it, including items in Trash. Use **Settings** for password changes and backups. A password change ends existing sessions.
8. Download a ZIP to save uploaded files and gallery metadata. Keep the original site folder separately because the ZIP lists static image paths only. Administrator restore adds missing items, including video thumbnails, and skips existing IDs. Items backed up from Trash restore as hidden.

Photos export as WebP up to 1920 pixels on the long side. Video conversion uses a browser download from jsDelivr on first use. It exports WebM up to 50 MB from sources up to 512 MB. Large conversions depend on device memory and codec support. Video preview colors can differ from the final export. Public YouTube and Vimeo links can also be added directly.

Deploy the HTML, CSS, JS and Pages Functions together. The dashboard creates its small `media_trash` table if missing. Existing media do not need reseeding. The previous local Node preview server does not implement the Pages dashboard API.

## If you forget your admin password

There is no public password-reset link. An existing admin must reset it from **Team accounts** for an Editor. To reset the administrator:

1. Open PowerShell in the project folder and run:

   ```powershell
   .\scripts\reset-admin-password.ps1
   ```

2. Enter the admin email, then type the new 12+ character password into the hidden password prompt.
3. Run the generated SQL against the correct remote D1 database:

   ```powershell
   npx.cmd wrangler d1 execute sepolia-decorators --remote --file=reset-admin.sql
   ```

4. Delete `reset-admin.sql` after Wrangler reports success. Open `/admin` and sign in with the new password. The reset ends existing sessions.

The script writes only the salted password hash to the temporary SQL file, not the plain password. If Wrangler says **“Authentication error”**, use `npx.cmd wrangler login`, approve access in the browser, and retry. If it reports **“0 rows changed”**, check the email address and database name.

## Current free limits and care

- Cloudflare Workers Free currently allows 100,000 Function requests per day. Once exceeded, dynamic API requests can fail until the daily reset; static site files remain available.
- One free D1 database currently has a **500 MB** size limit. The **5 GB** allowance is total D1 storage across the account, not one free database. Free D1 also has daily row-read and row-write limits. When a limit is exceeded, queries can fail until the daily reset. Check **D1 → Metrics** occasionally.
- Existing static pictures do not count against D1 storage. New uploads count toward the single database's 500 MB. The dashboard shows used bytes against that limit.
- Compressed videos are capped at 50 MB, and browser conversion accepts source files up to 512 MB. Range requests retrieve only the D1 chunks needed for the requested part of a video. D1 is not a specialist video service; avoid building a large video archive there.
- Passwords use PBKDF2-SHA-256 with a unique random salt and **100,000 iterations**. This matches Cloudflare Workers WebCrypto's supported maximum. A higher count makes each password guess more expensive for an attacker, but Workers currently rejects counts over 100,000. 100,000 therefore gives less resistance per guess than commonly recommended higher settings. A long password (at least 12 characters; a longer unique passphrase is better) and login throttling help compensate. The Workers Free CPU limit is 10 ms per request. I cannot confirm that PBKDF2 at 100,000 iterations stays under that limit in production; Cloudflare says heavier authentication work can take 10–20 ms, so the check is required on your deployed preview. Watch **Workers & Pages → your project → Metrics** for CPU-limit errors (Error 1102). If those appear during login, the requested PBKDF2 setting conflicts with the free CPU limit; the closest free-safe solution would be using a hosted identity provider, which would change the chosen stack, or moving auth to a plan with a higher CPU allowance. [Workers limits](https://developers.cloudflare.com/workers/platform/limits/) · [Workers Web Crypto](https://developers.cloudflare.com/workers/runtime-apis/web-crypto/)
- ZIP creation and restore happen in the browser and can use considerable memory for a very large library. Save monthly backups to your computer and keep the repository copy of `images/`.
- Cloudflare currently serves Pages static files without an inactivity pause, but no company can guarantee that a free plan will stay free forever. Quotas and plan terms can change. R2 is not used because enabling it may require a payment method.

## What the local checks cover

The local smoke test passed setup, setup lockout, login, throttling, reference-only seed counts, image upload and range response, an MP4-signature test payload, YouTube link creation, media edits, reorder, hide, metadata export, admin-created editor role restrictions, and static HTML availability. The MP4 test payload checks upload/chunk/range plumbing; it is not a playable video and does not prove real-device codec compatibility. The rebuilt dashboard was also checked with Chrome, a temporary SQLite database and the Pages handler. The checks covered photo conversion, WebM export with trimming and cropping, re-editing, ZIP restore with a linked poster, layout at 360, 768 and 1366 pixels, and a simulated failed replacement. Check larger files, touch gestures and provider playback on the deployed site.

The dashboard ZIP uses the store-only ZIP format and restore supports ZIPs made by this dashboard. If a backup is too large for the browser's available memory, make a D1 export with Wrangler and keep a separate copy of the project folder.
