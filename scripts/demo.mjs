// `npm run demo`: the dev server for a development build with the backend switched off, so the app runs on
// phone-only data: the made-up Toronto residents, and nothing touches the real server. For recording videos,
// so residents also send you songs within seconds (see src/sim/simulator.ts).
// (Blank values, not missing ones: a missing one would be filled back in from .env.)
import { spawn } from 'node:child_process';

const env = { ...process.env, EXPO_PUBLIC_SUPABASE_URL: '', EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY: '', EXPO_PUBLIC_SPOTIFY_CLIENT_ID: '', EXPO_PUBLIC_DEMO: '1' };
const npx = process.platform === 'win32' ? 'npx.cmd' : 'npx';
const child = spawn(npx, ['expo', 'start', '--dev-client', '--clear', ...process.argv.slice(2)], { env, stdio: 'inherit', shell: true });
child.on('exit', (code) => process.exit(code ?? 0));
