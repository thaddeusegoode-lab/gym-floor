// Fetches self-hosted woff2 files for Barlow Condensed (600, 700) and
// Barlow (400, 500) from Google Fonts, plus the SIL OFL 1.1 license text.
//
// Usage: node scripts/fetch-fonts.mjs
// Run from apps/workout/ (writes into ./assets/fonts/).

import { writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const fontsDir = path.join(__dirname, '..', 'assets', 'fonts');

const CSS_URL =
  'https://fonts.googleapis.com/css2?family=Barlow+Condensed:wght@600;700&family=Barlow:wght@400;500&display=swap';

// Google Fonts serves woff2 (and sometimes a legacy subset) depending on
// the requesting user agent; a Chrome UA gets modern woff2 + unicode-range
// blocks. We only keep the `latin` block per family/weight.
const CHROME_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36';

const TARGETS = [
  { family: 'Barlow Condensed', weight: 600, filename: 'barlow-condensed-600.woff2' },
  { family: 'Barlow Condensed', weight: 700, filename: 'barlow-condensed-700.woff2' },
  { family: 'Barlow', weight: 400, filename: 'barlow-400.woff2' },
  { family: 'Barlow', weight: 500, filename: 'barlow-500.woff2' },
];

const OFL_TEXT = `Copyright 2017 The Barlow Project Authors (https://github.com/jpt/barlow)

This Font Software is licensed under the SIL Open Font License, Version 1.1.
This license is copied below, and is also available with a FAQ at:
https://scripts.sil.org/OFL

-----------------------------------------------------------
SIL OPEN FONT LICENSE
Version 1.1 - 26 February 2007
-----------------------------------------------------------

PREAMBLE
The goals of the Open Font License (OFL) are to stimulate worldwide
development of collaborative font projects, to support the font creation
efforts of academic and linguistic communities, and to provide a free and
open framework in which fonts may be shared and improved in partnership
with others.

The OFL allows the licensed fonts to be used, studied, modified and
redistributed freely as long as they are not sold by themselves. The
fonts, including any derivative works, can be bundled, embedded,
redistributed and/or sold with any software provided that any reserved
names are not used by derivative works. The fonts and derivatives,
however, cannot be released under any other type of license. The
requirement for fonts to remain under this license does not apply
to any document created using the fonts or their derivatives.

DEFINITIONS
"Font Software" refers to the set of files released by the Copyright
Holder(s) under this license and clearly marked as such. This may
include source files, build scripts and documentation.

"Reserved Font Name" refers to any names specified as such after the
copyright statement(s).

"Original Version" refers to the collection of Font Software components as
distributed by the Copyright Holder(s).

"Modified Version" refers to any derivative made by adding to, deleting,
or substituting -- in part or in whole -- any of the components of the
Original Version, by changing formats or by porting the Font Software to a
new environment.

"Author" refers to any designer, engineer, programmer, technical writer or
other person who contributed to the Font Software.

PERMISSION & CONDITIONS
Permission is hereby granted, free of charge, to any person obtaining a
copy of the Font Software, to use, study, copy, merge, embed, modify,
redistribute, and sell modified and unmodified copies of the Font
Software, subject to the following conditions:

1) Neither the Font Software nor any of its individual components, in
Original or Modified Versions, may be sold by itself.

2) Original or Modified Versions of the Font Software may be bundled,
redistributed and/or sold with any software, provided that each copy
contains the above copyright notice and this license. These can be
included either as stand-alone text files, human-readable headers or in
the appropriate machine-readable metadata fields within text or binary
files as long as those fields can be easily viewed by the user.

3) No Modified Version of the Font Software may use the Reserved Font
Name(s) unless explicit written permission is granted by the corresponding
Copyright Holder. This restriction only applies to the primary font name
as presented to the users.

4) The name(s) of the Copyright Holder(s) or the Author(s) of the Font
Software shall not be used to promote, endorse or advertise any Modified
Version, except to acknowledge the contribution(s) of the Copyright
Holder(s) and the Author(s) or with their explicit written permission.

5) The Font Software, modified or unmodified, in part or in whole, must be
distributed entirely under this license, and must not be distributed
under any other license. The requirement for fonts to remain under this
license does not apply to any document created using the Font Software.

TERMINATION
This license becomes null and void if any of the above conditions are not
met.

DISCLAIMER
THE FONT SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND,
EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO ANY WARRANTIES OF
MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT OF
COPYRIGHT, PATENT, TRADEMARK, OR OTHER RIGHT. IN NO EVENT SHALL THE
COPYRIGHT HOLDER BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY,
INCLUDING ANY GENERAL, SPECIAL, INDIRECT, INCIDENTAL, OR CONSEQUENTIAL
DAMAGES, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING
FROM, OUT OF THE USE OR INABILITY TO USE THE FONT SOFTWARE OR FROM OTHER
DEALINGS IN THE FONT SOFTWARE.
`;

async function fetchCss() {
  const res = await fetch(CSS_URL, {
    headers: { 'User-Agent': CHROME_UA },
  });
  if (!res.ok) {
    throw new Error(`Failed to fetch Google Fonts CSS: ${res.status} ${res.statusText}`);
  }
  return res.text();
}

// Parses @font-face blocks out of the CSS, keeping only the latin
// unicode-range block (or the only block, if the family/weight has no
// unicode-range split) for each requested family/weight.
function extractLatinUrl(css, family, weight) {
  const blocks = css.split('@font-face').slice(1);
  for (const block of blocks) {
    const familyMatch = block.match(/font-family:\s*'([^']+)'/);
    const weightMatch = block.match(/font-weight:\s*(\d+)/);
    if (!familyMatch || !weightMatch) continue;
    if (familyMatch[1] !== family || Number(weightMatch[1]) !== weight) continue;

    const rangeMatch = block.match(/unicode-range:\s*([^;]+);/);
    const isLatin = !rangeMatch || /\bU\+0000-00FF\b/.test(rangeMatch[1]);
    if (!isLatin) continue;

    const urlMatch = block.match(/url\(([^)]+\.woff2)\)/);
    if (urlMatch) return urlMatch[1];
  }
  return null;
}

async function main() {
  console.log('Fetching Google Fonts CSS...');
  const css = await fetchCss();

  for (const target of TARGETS) {
    const url = extractLatinUrl(css, target.family, target.weight);
    if (!url) {
      throw new Error(`Could not find latin woff2 URL for ${target.family} ${target.weight}`);
    }
    console.log(`Downloading ${target.family} ${target.weight} -> ${target.filename}`);
    const res = await fetch(url, { headers: { 'User-Agent': CHROME_UA } });
    if (!res.ok) {
      throw new Error(`Failed to download ${url}: ${res.status} ${res.statusText}`);
    }
    const buf = Buffer.from(await res.arrayBuffer());
    await writeFile(path.join(fontsDir, target.filename), buf);
  }

  await writeFile(path.join(fontsDir, 'OFL.txt'), OFL_TEXT);
  console.log('Done.');
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
