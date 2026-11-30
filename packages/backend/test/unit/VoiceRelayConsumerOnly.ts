/*
 * SPDX-FileCopyrightText: Chalk <chalkpe@gmail.com>
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { expect, test } from 'vitest';
import type { Config } from '@/config.js';
import type { HttpRequestService } from '@/core/HttpRequestService.js';
import { VoiceRelayClient } from '@/core/VoiceRelayClient.js';
import { VoiceRelayConsumerService } from '@/core/VoiceRelayConsumerService.js';
import type { VoiceRelayStorage } from '@/core/VoiceRelayStorage.js';

test('consumer settings store no client key or client identifier', async () => {
	const values = new Map<string, unknown>();
	const storage = {
		read: async <T>(key: string): Promise<T | null> => (values.get(key) as T | undefined) ?? null,
		write: async (key: string, value: unknown): Promise<void> => { values.set(key, value); },
		query: async () => ({ rows: [], rowCount: 0 }),
		lock: async <T>(_key: string, run: () => Promise<T>): Promise<T> => run(),
	} as unknown as VoiceRelayStorage;
	const config = { url: 'https://consumer.test' } as Config;
	const client = new VoiceRelayClient(config, {} as HttpRequestService, storage);
	const consumer = new VoiceRelayConsumerService(config, storage, client);
	const [saved] = await consumer.saveProvider({ id: 'relay', origin: 'https://relay.test', secret: 'x'.repeat(48), enabled: true });
	expect(saved).not.toHaveProperty('clientId');
	expect(saved).not.toHaveProperty('keyId');
	expect(saved).not.toHaveProperty('secret');
});

test('initial migration creates only consumer storage and direct revocation state', async () => {
	const { VoiceRelay1796022534083 } = await import('../../migration/1796022534083-VoiceRelay.js');
	const statements: string[] = [];
	const runner = { query: async (sql: string) => { statements.push(sql); } };
	await new VoiceRelay1796022534083().up(runner);
	const createdTables = statements.filter(sql => sql.startsWith('CREATE TABLE'));
	expect(createdTables).toHaveLength(2);
	expect(createdTables.some(sql => sql.includes('voice_token_generation'))).toBe(true);
	expect(createdTables.some(sql => sql.includes('consumer_state'))).toBe(true);
	expect(statements.join('\n')).not.toMatch(/client_request_limits|participant_tokens|relay_installation|allocations"|"clients"|webhooks/);
	const down: string[] = [];
	await new VoiceRelay1796022534083().down({ query: async (sql: string) => { down.push(sql); } });
	expect(down).toHaveLength(2);
});
