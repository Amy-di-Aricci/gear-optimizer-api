// One-off export of the legacy game data bundled in the frontend repo into
// JSON files that the seed reads (scripts/seed/legacy-data/). Re-run it when
// the frontend's data changes before the switch to the API, then review the
// diff:
//
//   npm run seed:export -- ../gear-optimiser
//
// The frontend is an ES module package written in TypeScript, which neither
// Node nor ts-node can require from this CommonJS project. So each file is
// transpiled with the TypeScript compiler we already depend on and run with a
// minimal module loader. This executes the frontend's own source code, the
// same trust as running its build; point it only at a checkout you trust.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import ts from 'typescript';

const OUTPUT_DIR = join(__dirname, 'legacy-data');

type Exports = Record<string, unknown>;
const cache = new Map<string, Exports>();

function resolveFile(from: string, specifier: string): string {
  const base = resolve(dirname(from), specifier);
  const candidates = [base, `${base}.ts`, join(base, 'index.ts')];
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- paths inside the frontend checkout given on the command line
  const found = candidates.find((path) => existsSync(path) && path !== from);
  if (!found) throw new Error(`Cannot resolve ${specifier} from ${from}`);
  return found;
}

function load(file: string): Exports {
  const cached = cache.get(file);
  if (cached) return cached;

  // eslint-disable-next-line security/detect-non-literal-fs-filename -- see resolveFile
  const source = readFileSync(file, 'utf8');
  if (file.endsWith('.json')) {
    const data = JSON.parse(source) as unknown;
    const exports = { default: data };
    cache.set(file, exports);
    return exports;
  }

  const { outputText } = ts.transpileModule(source, {
    fileName: file,
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2023,
      esModuleInterop: true,
    },
  });
  const module = { exports: {} as Exports };
  cache.set(file, module.exports);
  const localRequire = (specifier: string): Exports => {
    if (!specifier.startsWith('.')) {
      throw new Error(
        `${file} imports package "${specifier}"; only data files can be exported`,
      );
    }
    return load(resolveFile(file, specifier));
  };
  // eslint-disable-next-line @typescript-eslint/no-implied-eval -- runs transpiled frontend source, see the header comment
  const run = new Function('require', 'module', 'exports', outputText) as (
    require: (specifier: string) => Exports,
    module: { exports: Exports },
    exports: Exports,
  ) => void;
  run(localRequire, module, module.exports);
  return module.exports;
}

function writeJson(name: string, data: unknown): void {
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- fixed file names in this directory
  writeFileSync(join(OUTPUT_DIR, name), `${JSON.stringify(data, null, 2)}\n`);
}

function main(): void {
  const frontendArg = process.argv[2];
  if (!frontendArg) {
    throw new Error(
      'Usage: npm run seed:export -- <path to the gear-optimiser checkout>',
    );
  }
  const frontend = resolve(frontendArg);
  const src = (path: string) => join(frontend, 'src', path);

  const specs = load(src('globals/specs.ts'));
  const seasons = load(src('globals/seasons.ts'));
  const lootSources = load(src('globals/lootSources.ts'));
  const gearStore = load(src('store/gear-store.json'));
  const manualItems = load(src('store/manual_items.ts'));

  const commit = execFileSync('git', ['-C', frontend, 'rev-parse', 'HEAD'], {
    encoding: 'utf8',
  }).trim();

  writeJson('reference.json', {
    frontendCommit: commit,
    specs: specs.ALL_SPECS,
    seasons: seasons.SEASON_INFO_LOOKUP,
    seasonImages: seasons.SEASON_IMAGES_LOOKUP,
    seasonDungeons: seasons.SEASON_DUNGEONS_LOOKUP,
    seasonRaids: seasons.SEASON_RAIDS_LOOKUP,
    expansionNames: seasons.EXPANSION_NAME_LOOKUP,
    expansionImages: seasons.EXPANSION_IMAGE_LOOKUP,
    expansionSlimImages: seasons.EXPANSION_SLIM_IMAGE_LOOKUP,
    dungeonNames: lootSources.DUNGEONS_NAMES_LOOKUP,
    dungeonImages: lootSources.DUNGEON_IMAGE_LOOKUP,
    raidNames: lootSources.RAID_NAMES_LOOKUP,
    raidImages: lootSources.RAID_IMAGE_LOOKUP,
    raidBosses: lootSources.ALL_RAID_BOSSES,
    bossNames: lootSources.BOSS_NAMES_LOOKUP,
  });
  writeJson('items.json', gearStore.default);
  writeJson('manual-items.json', manualItems.MANUAL_ITEMS);

  console.log(`Exported legacy data from frontend commit ${commit}`);
}

main();
