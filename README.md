<div align="center">

# Capitals

**Learn Capitals**

Map-first trainer for world capitals — drill by continent, quiz on the map, unlock the world as you master it.

[![Live Demo](https://img.shields.io/badge/Live_Demo-learncapitals.vercel.app-003057?style=for-the-badge)](https://learncapitals.vercel.app)
[![React](https://img.shields.io/badge/React_19-61DAFB?style=flat&logo=react&logoColor=black)](https://react.dev)
[![Vite](https://img.shields.io/badge/Vite-646CFF?style=flat&logo=vite&logoColor=white)](https://vite.dev)
[![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?style=flat&logo=typescript&logoColor=white)](https://www.typescriptlang.org)
[![Tailwind](https://img.shields.io/badge/Tailwind_v4-06B6D4?style=flat&logo=tailwindcss&logoColor=white)](https://tailwindcss.com)

**[Try it live →](https://learncapitals.vercel.app)**

<br />

<img src="docs/readme/demo.gif" alt="Capitals desktop demo: globe landing, continent drill, find quiz, name capital, and results" width="720" />

</div>

<br />

## Features

<table>
<tr>
<td width="33%" align="center" valign="top">

<img src="docs/readme/02-drill-map-africa.png" alt="Continent drill on Africa" width="220" />

**Learn on the map**

Open a continent and run flashcards, multiple choice, or type-it drills — country ↔ capital, either direction.

</td>
<td width="33%" align="center" valign="top">

<img src="docs/readme/04-find-quiz-africa.png" alt="Find the country quiz" width="220" />

**Quiz on the map**

Find the country by tapping the map, or name the capital — with timers, hard mode, and review of misses.

</td>
<td width="33%" align="center" valign="top">

<img src="docs/readme/07-results.png" alt="Quiz results and mastery" width="220" />

**Mastery unlocks World**

Map tint shows what you know. Answer a country correctly twice (a miss steps it back) to master it, and unlock the full world at 80% — progress stays in your browser. To show how you compare on the Daily, its number and your five round scores are sent anonymously and only added to totals (you can switch this off in Settings).

</td>
</tr>
</table>

Built as a mobile-first geography learning loop.

## Stack

- **React 19** + **Vite** + **TypeScript**
- **D3** + **world-atlas** for the globe and flat map
- **Tailwind CSS v4** + **shadcn/ui**
- Deployed on **Vercel** ([learncapitals.vercel.app](https://learncapitals.vercel.app))

## Quick start

```bash
git clone https://github.com/tobi-obitayo/capitals-app.git
cd capitals-app
npm install
npm run dev
```

## Daily comparison (optional)

`api/daily.js` is a Vercel Function that keeps anonymous totals in Upstash Redis, per puzzle and for all of them together (a puzzle with fewer than 20 players is compared with all scores). Connect a Redis database to the Vercel project (it adds `KV_REST_API_URL` and `KV_REST_API_TOKEN`) and redeploy. Without one, the Daily works the same and shows no comparison. Production, preview and local counts are kept apart.

## License

[MIT](LICENSE)
