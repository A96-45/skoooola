const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const outputDirectory = path.resolve('.qa');
const jestResultsPath = path.join(outputDirectory, 'jest-results.json');
const statusPath = path.join(outputDirectory, 'qa-status.json');
const jestCliPath = path.resolve('node_modules/jest/bin/jest.js');

fs.mkdirSync(outputDirectory, { recursive: true });
fs.rmSync(jestResultsPath, { force: true });

const result = spawnSync(
  process.execPath,
  [jestCliPath, '--runInBand', '--json', `--outputFile=${jestResultsPath}`],
  { stdio: 'inherit' }
);

let report;
if (fs.existsSync(jestResultsPath)) {
  const jestResults = JSON.parse(fs.readFileSync(jestResultsPath, 'utf8'));
  report = {
    generatedAt: new Date().toISOString(),
    status: jestResults.success ? 'passed' : 'failed',
    suites: jestResults.testResults.map((suite) => ({
      component: path.basename(suite.name).replace(/\.(test|spec)\.[^.]+$/, ''),
      status: suite.status,
      passed: suite.assertionResults.filter((test) => test.status === 'passed').length,
      failed: suite.assertionResults.filter((test) => test.status === 'failed').length,
    })),
  };
} else {
  report = {
    generatedAt: new Date().toISOString(),
    status: 'failed',
    suites: [],
    error: 'Jest did not produce a result file.',
  };
}

fs.writeFileSync(statusPath, `${JSON.stringify(report, null, 2)}\n`);
console.log(`QA status report: ${path.relative(process.cwd(), statusPath)}`);

if (result.error) {
  console.error(result.error);
  process.exitCode = 1;
} else {
  process.exitCode = result.status === 0 && report.status === 'passed' ? 0 : 1;
}
