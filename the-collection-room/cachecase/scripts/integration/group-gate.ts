/// <reference types="node" />
// The group-messaging server switch (private.group_messaging_config, OFF by
// default — 20261205120000_group_conversations.sql) for LOCAL integration
// tests only. It is writable by the database owner alone (not even
// service_role), so it is flipped with psql inside the stack's own Postgres
// container.
//
// Refuses unless:
//   * the stack is an isolated, disposable one (local-stack.ts: never the
//     primary "cachecase" stack), and
//   * the container belongs to the same stack as the API the test talks to.
//
// withGroupGateOn() turns it on, runs the body, and turns it OFF again on
// success, on failure, on an uncaught exception and on Ctrl-C / SIGTERM.
import { execFileSync } from 'node:child_process';

import { localStack } from './local-stack.ts';

export type GroupGate = { project: string; db: string; isOn: () => boolean; setOn: (on: boolean) => void };

export function groupGate(apiUrl: string): GroupGate {
  const stack = localStack();
  if (stack.st.API_URL !== apiUrl) throw new Error(`Refusing: API ${apiUrl} and container ${stack.db} are different stacks.`);
  if (!stack.isolated) {
    throw new Error(`Refusing: the group server switch is only toggled on an isolated stack, not "${stack.project}".`);
  }
  const psql = (sql: string) =>
    execFileSync('docker', ['exec', stack.db, 'psql', '-U', 'postgres', '-X', '-v', 'ON_ERROR_STOP=1', '-Atc', sql], { encoding: 'utf8' }).trim();
  return {
    project: stack.project,
    db: stack.db,
    isOn: () => psql('SELECT enabled FROM private.group_messaging_config WHERE id') === 't',
    setOn: (on: boolean) => {
      psql(`UPDATE private.group_messaging_config SET enabled = ${on ? 'true' : 'false'}, changed_at = clock_timestamp(), changed_by = current_user WHERE id`);
    },
  };
}

export async function withGroupGateOn<T>(gate: GroupGate, body: () => Promise<T>): Promise<T> {
  const off = () => {
    try {
      gate.setOn(false);
    } catch (e) {
      console.error(`!! could not turn the group switch OFF on ${gate.project}:`, e);
    }
  };
  const onSignal = (signal: NodeJS.Signals) => {
    off();
    process.exit(signal === 'SIGINT' ? 130 : 143);
  };
  process.once('exit', off);
  process.once('SIGINT', onSignal);
  process.once('SIGTERM', onSignal);
  gate.setOn(true);
  try {
    return await body();
  } finally {
    off();
    process.removeListener('exit', off);
    process.removeListener('SIGINT', onSignal);
    process.removeListener('SIGTERM', onSignal);
  }
}
