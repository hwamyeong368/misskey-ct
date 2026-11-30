/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { createHash, randomUUID } from 'node:crypto';
import { AsyncLocalStorage } from 'node:async_hooks';
import { Inject, Injectable, Optional } from '@nestjs/common';
import { AccessToken, RoomConfiguration, RoomServiceClient, TrackSource, TwirpError, WebhookReceiver } from 'livekit-server-sdk';
import type { WebhookEvent } from 'livekit-server-sdk';
import type { DataSource, QueryRunner } from 'typeorm';
import type pg from 'pg';
import { DI } from '@/di-symbols.js';
import type { Config, VoiceCallConfig } from '@/config.js';
import type { MiMeta } from '@/models/Meta.js';
import type { MiUser } from '@/models/User.js';
import { bindThis } from '@/decorators.js';
import { reportedVoiceStatus } from '@/core/voice-participant-status.js';
import { VoiceRelayConsumerService, type RelayCall, type RelayRtc } from '@/core/VoiceRelayConsumerService.js';
import { VoiceRelayError } from '@/core/VoiceRelayClient.js';
import { withAdmission } from '@/core/voice-relay/admission.js';
import { validateLiveKitVerificationKeys, verifyLiveKitToken } from '@/core/voice-relay/livekit-verification.js';
import type { ScreenShareLimits } from '@/core/voice-relay/screen-share-limits.js';
import type { IceServer } from '@/core/CloudflareTurnService.js';

const ROOM_NAME_PREFIX = 'chatRoom:';

export type VoiceCallLivekitSource = 'yaml' | 'custom' | 'disabled';

export type ResolvedLiveKitConfig = NonNullable<VoiceCallConfig['livekit']> & {
	source: 'yaml' | 'custom';
};

type DirectServer = { fingerprint: string };
type DirectCall = { generation: string; state: 'pending' | 'active' | 'ended'; slots: number; server?: DirectServer };
export type RtcParticipant = { identity: string; userId: string; canScreenShare: boolean };

export function isValidCustomLiveKitUrl(raw: string | null | undefined): boolean {
	if (!raw) return false;
	try {
		const url = new URL(raw);
		return ['http:', 'https:'].includes(url.protocol)
			&& !url.username
			&& !url.password
			&& !url.search
			&& !url.hash;
	} catch {
		return false;
	}
}

export function resolveLiveKitConfig(
	config: Pick<Config, 'voiceCall'>,
	meta?: Partial<Pick<MiMeta, 'voiceCallLivekitSource' | 'voiceCallLivekitUrl' | 'voiceCallLivekitApiKey' | 'voiceCallLivekitApiSecret'>> | null,
): ResolvedLiveKitConfig | null {
	const source = meta?.voiceCallLivekitSource ?? 'yaml';
	if (source === 'disabled') return null;

	if (source === 'custom') {
		const url = (meta?.voiceCallLivekitUrl ?? '').trim();
		const apiKey = (meta?.voiceCallLivekitApiKey ?? '').trim();
		const apiSecret = (meta?.voiceCallLivekitApiSecret ?? '').trim();
		if (!isValidCustomLiveKitUrl(url) || !apiKey || !apiSecret) return null;
		return {
			source: 'custom',
			internalUrl: url,
			apiKey,
			apiSecret,
		};
	}

	const yaml = config.voiceCall?.livekit;
	if (yaml == null) return null;
	return {
		source: 'yaml',
		internalUrl: yaml.internalUrl,
		apiKey: yaml.apiKey,
		apiSecret: yaml.apiSecret,
		...(yaml.verificationKeys ? { verificationKeys: yaml.verificationKeys } : {}),
	};
}

/** Call only after the token is verified by the local SFU key or the selected provider. */
function participantOfVerifiedToken(token: string): RtcParticipant | null {
	try {
		const claims: unknown = JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString());
		if (claims == null || typeof claims !== 'object') return null;
		const { sub, metadata, video } = claims as Record<string, unknown>;
		const userId = userIdOfMetadata(typeof metadata === 'string' ? metadata : undefined);
		if (typeof sub !== 'string' || !sub || !userId || video == null || typeof video !== 'object') return null;
		const grant = video as Record<string, unknown>;
		if (grant.roomJoin !== true || (!Array.isArray(grant.canPublishSources) && grant.canPublishSources != null)) return null;
		const sources = grant.canPublishSources as unknown[] | undefined;
		const canScreenShare = grant.canPublish !== false && (!sources || sources.length === 0 || sources.includes('screen_share') || sources.includes('screen_share_audio'));
		return { identity: sub, userId, canScreenShare };
	} catch {
		return null;
	}
}

export type LiveKitParticipant = {
	identity: string;
	userId: MiUser['id'];
	screenSharing: boolean;
	micMuted?: boolean;
	deafened?: boolean;
	recording?: boolean;
	canScreenShare?: boolean;
	micTrackSid: string | null;
};

/**
 * LiveKit (SFU) および音声リレーとの境界。
 * トークン発行、ルーム管理、webhook 検証、リレー調停・失効管理を担う。
 * arti: copied from choco (chalkpe/cherrypick)
 */
@Injectable()
export class LiveKitService {
	protected roomService: RoomServiceClient | null = null;
	private cachedRoomServiceKey: string | null = null;
	private readonly rtcIpBudget = new Map<string, { started: number; count: number }>();
	private readonly participantLock = new AsyncLocalStorage<{ roomId: string; identity: string; runner: QueryRunner; digest: string; active: boolean }>();

	constructor(
		@Inject(DI.config)
		private config: Config,

		@Optional()
		@Inject(DI.meta)
		private meta?: MiMeta,

		@Optional()
		private relay?: VoiceRelayConsumerService,

		@Optional()
		@Inject(DI.db)
		private db?: DataSource,
	) {
		validateLiveKitVerificationKeys(config.voiceCall?.livekit?.verificationKeys);
		this.syncRoomService();
	}

	public get isDirectEnabled(): boolean {
		return this.resolveConfig() != null;
	}

	public get isRelayEnabled(): boolean {
		return this.relay?.isEnabled === true || this.relay?.hasRetainedCalls === true;
	}

	public get isEnabled(): boolean {
		return this.isDirectEnabled || this.isRelayEnabled;
	}

	private get hasRelayConfiguration(): boolean {
		return !!this.relay && (!!this.relay.providers?.length || this.relay.hasRetainedCalls === true);
	}

	private get preferRelay(): boolean {
		return this.meta?.voiceCallPreferRelay ?? this.config.voiceCall?.preferRelay ?? false;
	}

	@bindThis
	public async refreshCapability(): Promise<void> {
		if (!this.relay) return;
		try {
			await this.relay.allProviders();
		} catch (error) {
			if (!['42P01', '3F000'].includes((error as { code?: string }).code ?? '')) throw error;
		}
	}

	@bindThis
	public onRelayChange(callback: (roomId: string) => void): void {
		this.relay?.changes.on('change', callback);
	}

	@bindThis
	public async isRoomUnavailable(roomId: string): Promise<boolean> {
		return this.hasRelayConfiguration && (await this.relayCall(roomId))?.unavailable === true;
	}

	@bindThis
	public async relayCredentials(
		roomId: string,
		params: { identity: string; userId: string; canScreenShare: boolean },
		getOwnIceServers?: () => Promise<IceServer[] | null>,
	): Promise<{ token: string; iceServers: IceServer[] | null; mediaProvider: string; screenShareLimits?: ScreenShareLimits } | null> {
		if (!this.relay || !this.hasRelayConfiguration) return null;
		const call = await this.relayCall(roomId);
		if (call?.state !== 'active') return null;
		const own = getOwnIceServers ? await getOwnIceServers() : null;
		const result = await this.relay.join(roomId, { identity: params.identity, userId: params.userId, allowScreenShare: params.canScreenShare }, own !== null ? false : undefined);
		return { ...result, iceServers: own ?? result.iceServers };
	}

	@bindThis
	public async connectionInfo(roomId: string): Promise<{ mediaProvider?: string }> {
		if (!this.hasRelayConfiguration) return {};
		const call = await this.relayCall(roomId);
		return call?.state === 'active' ? { mediaProvider: call.provider.origin } : {};
	}

	@bindThis
	public async relayRtc(url: string): Promise<RelayRtc | null> {
		return this.relay ? this.relay.rtc(url) : null;
	}

	@bindThis
	public getActiveSource(): 'yaml' | 'custom' | null {
		return this.resolveConfig()?.source ?? null;
	}

	@bindThis
	public getPublicUrl(): string {
		return `${this.config.url}/livekit`;
	}

	@bindThis
	public getInternalUrl(): string {
		return this.requireConfig().internalUrl;
	}

	@bindThis
	public roomNameOf(roomId: string): string {
		return `${ROOM_NAME_PREFIX}${roomId}`;
	}

	@bindThis
	public roomIdOf(roomName: string): string | null {
		if (!roomName.startsWith(ROOM_NAME_PREFIX)) return null;
		const roomId = roomName.slice(ROOM_NAME_PREFIX.length);
		return roomId.length > 0 ? roomId : null;
	}

	@bindThis
	public identityOf(user: { id: string; host: string | null; uri: string | null }): string {
		if (user.host == null) return `${this.config.url}/users/${user.id}`;
		if (user.uri == null) throw new Error('remote user without uri');
		return user.uri;
	}

	private async releaseDirectTokenLock(runner: QueryRunner, lock: string, locked: boolean): Promise<void> {
		try {
			if (locked) await runner.query('SELECT pg_advisory_unlock(hashtextextended($1,1794232026))', [lock]);
		} catch (error) {
			// A failed unlock must not return a session holding an advisory lock to the pool.
			await (runner as unknown as { releasePostgresConnection(error: Error): Promise<void> }).releasePostgresConnection(new Error('Direct voice database unlock failed'));
			throw error;
		} finally {
			await runner.release();
		}
	}

	/** A session-level lock serializes mint, admission and kick across application workers. */
	private async withDirectTokenLock<T>(roomId: string, identity: string, run: (runner: QueryRunner, digest: string) => Promise<T>): Promise<T> {
		const existing = this.participantLock.getStore();
		if (existing?.active && existing.roomId === roomId && existing.identity === identity) return run(existing.runner, existing.digest);
		const digest = createHash('sha256').update(identity).digest('hex');
		const lock = `direct-voice-token:${roomId}:${digest}`;
		const pool = (this.db?.driver as unknown as { master?: pg.Pool } | undefined)?.master;
		if (!this.db || !pool) throw new VoiceRelayError('PROVIDER_UNAVAILABLE');
		const db = this.db;
		return withAdmission(pool, () => new VoiceRelayError('RATE_LIMITED', 429), async () => {
			const runner = db.createQueryRunner();
			await runner.connect();
			let locked = false;
			try {
				await runner.query('SELECT pg_advisory_lock(hashtextextended($1,1794232026))', [lock]);
				locked = true;
				const state = { roomId, identity, runner, digest, active: true };
				try {
					return await this.participantLock.run(state, () => run(runner, digest));
				} finally {
					state.active = false;
				}
			} finally {
				await this.releaseDirectTokenLock(runner, lock, locked);
			}
		}, true);
	}

	@bindThis
	public async withParticipantAdmission<T>(roomId: string, identity: string, authorize: () => Promise<boolean>, run: () => Promise<T>): Promise<T> {
		if (!this.db) return run();
		const digest = createHash('sha256').update(identity).digest('hex');
		const pool = (this.db.driver as unknown as { master?: pg.Pool } | undefined)?.master;
		if (!pool) throw new VoiceRelayError('PROVIDER_UNAVAILABLE');
		const db = this.db;
		const observed = await withAdmission(
			pool,
			() => new VoiceRelayError('RATE_LIMITED', 429),
			() => db.query('INSERT INTO voice_token_generation(room_id,identity_digest,generation) VALUES($1,$2,$3) ON CONFLICT(room_id,identity_digest) DO UPDATE SET generation=voice_token_generation.generation RETURNING generation,pending', [roomId, digest, randomUUID()]),
			true,
		);
		if (typeof observed[0]?.generation !== 'string') throw new VoiceRelayError('PARTICIPANT_REVOKED', 403);
		return this.withDirectTokenLock(roomId, identity, async (runner, lockedDigest) => {
			const current = await this.currentDirectGeneration(runner, roomId, lockedDigest);
			if (current.generation !== observed[0].generation || !await authorize()) throw new VoiceRelayError('PARTICIPANT_REVOKED', 403);
			if (current.pending) {
				// Keep the revoked generation until the SFU confirms removal, then recheck permissions.
				await this.removeFromSfu(roomId, identity);
				const cleared = await runner.query('UPDATE voice_token_generation SET pending=false WHERE room_id=$1 AND identity_digest=$2 AND generation=$3 AND pending=true RETURNING generation', [roomId, lockedDigest, current.generation]);
				if (cleared.length !== 1 || !await authorize()) throw new VoiceRelayError('PARTICIPANT_REVOKED', 403);
			}
			return run();
		});
	}

	private async currentDirectGeneration(runner: QueryRunner, roomId: string, digest: string): Promise<{ generation: string; pending: boolean }> {
		await runner.query('INSERT INTO voice_token_generation(room_id,identity_digest,generation) VALUES($1,$2,$3) ON CONFLICT(room_id,identity_digest) DO NOTHING', [roomId, digest, randomUUID()]);
		const rows = await runner.query('SELECT generation,pending FROM voice_token_generation WHERE room_id=$1 AND identity_digest=$2', [roomId, digest]);
		if (typeof rows[0]?.generation !== 'string') throw new VoiceRelayError('PROVIDER_UNAVAILABLE');
		return { generation: rows[0].generation, pending: rows[0].pending === true };
	}

	private async relayCall(roomId: string): Promise<RelayCall | null> {
		if (!this.relay) return null;
		return this.isDirectEnabled ? this.relay.storage.directLock(`allocation:${roomId}`, () => this.relay!.get(roomId)) : this.relay.get(roomId);
	}

	private async isLocalRoom(roomId: string): Promise<boolean> {
		if (!this.isDirectEnabled) return false;
		const call = await this.relayCall(roomId);
		return !call || call.state === 'ended';
	}

	private async localRoom(roomId: string) {
		const roomService = this.syncRoomService();
		if (roomService == null) return undefined;
		return (await roomService.listRooms([this.roomNameOf(roomId)])).find(room => room.name === this.roomNameOf(roomId));
	}

	private directServer(): DirectServer | undefined {
		const livekit = this.resolveConfig();
		return livekit ? this.directServerOf(livekit) : undefined;
	}

	private directServerOf(livekit: NonNullable<VoiceCallConfig['livekit']>): DirectServer {
		return { fingerprint: createHash('sha256').update(JSON.stringify([livekit.internalUrl, livekit.apiKey])).digest('hex') };
	}

	private retainedLivekits(): NonNullable<VoiceCallConfig['livekit']>[] {
		const customUrl = (this.meta?.voiceCallLivekitUrl ?? '').trim();
		const customKey = (this.meta?.voiceCallLivekitApiKey ?? '').trim();
		const customSecret = (this.meta?.voiceCallLivekitApiSecret ?? '').trim();
		const custom = isValidCustomLiveKitUrl(customUrl) && customKey && customSecret
			? { internalUrl: customUrl, apiKey: customKey, apiSecret: customSecret }
			: undefined;
		return [this.config.voiceCall?.livekit, custom].filter((value): value is NonNullable<VoiceCallConfig['livekit']> => value != null);
	}

	private async retainedRoomExists(roomId: string, direct: DirectCall): Promise<boolean | null> {
		let checked = false;
		let unavailable = false;
		for (const livekit of this.retainedLivekits()) {
			if (direct.server && this.directServerOf(livekit).fingerprint !== direct.server.fingerprint) continue;
			try {
				const rooms = await new RoomServiceClient(livekit.internalUrl, livekit.apiKey, livekit.apiSecret).listRooms([this.roomNameOf(roomId)]);
				checked = true;
				if (rooms.some(room => room.name === this.roomNameOf(roomId))) return true;
			} catch {
				unavailable = true;
			}
		}
		return checked && !unavailable ? false : null;
	}

	@bindThis
	public async retireEndedDirectRooms(): Promise<void> {
		if (!this.isDirectEnabled || !this.hasRelayConfiguration || !this.relay) return;
		const storage = this.relay.storage;
		const rows = await storage.query('SELECT key FROM consumer_state WHERE key LIKE \'direct:%\' AND value->>\'state\' IN (\'active\', \'pending\')');
		for (const { key } of rows.rows as { key: string }[]) {
			const roomId = key.slice('direct:'.length);
			await storage.directLock(`allocation:${roomId}`, async () => {
				const direct = await storage.read<DirectCall>(key);
				if (!direct || direct.state === 'ended') return;
				const server = this.directServer();
				if (direct.server && direct.server.fingerprint !== server?.fingerprint) return;
				// Keep the allocation if the SFU cannot confirm that the room is gone.
				const room = await this.localRoom(roomId).catch(() => null);
				if (room === undefined) await storage.write(key, { ...direct, state: 'ended' });
				else if (room && server && !direct.server) await storage.write(key, { ...direct, server });
			});
		}
	}

	@bindThis
	public async createJoinToken(params: { roomId: string; identity: string; userId: string; canScreenShare: boolean; voiceSessionGeneration?: string; maxParticipants?: number }): Promise<string> {
		const delegated = await this.relayCredentials(params.roomId, params);
		if (delegated) return delegated.token;
		if (this.db && params.voiceSessionGeneration === undefined) {
			return this.withDirectTokenLock(params.roomId, params.identity, async (runner, digest) => {
				const current = await this.currentDirectGeneration(runner, params.roomId, digest);
				if (current.pending) throw new VoiceRelayError('DIRECT_REMOVAL_PENDING');
				const room = await this.localRoom(params.roomId);
				if (!room) throw new VoiceRelayError('PROVIDER_UNAVAILABLE');
				const maxParticipants = room.maxParticipants || params.maxParticipants || this.meta?.voiceCallMaxParticipants || 10;
				return this.mintDirectJoinToken({ ...params, voiceSessionGeneration: current.generation, maxParticipants });
			});
		}
		return this.mintDirectJoinToken(params);
	}

	private async mintDirectJoinToken(params: { roomId: string; identity: string; userId: string; canScreenShare: boolean; voiceSessionGeneration?: string; maxParticipants?: number }): Promise<string> {
		const { apiKey, apiSecret } = this.requireConfig();
		const token = new AccessToken(apiKey, apiSecret, {
			identity: params.identity,
			ttl: '10m',
			metadata: JSON.stringify({ userId: params.userId, ...(params.voiceSessionGeneration ? { voiceSessionGeneration: params.voiceSessionGeneration } : {}) }),
		});
		if (params.maxParticipants != null) {
			token.roomConfig = new RoomConfiguration({ maxParticipants: params.maxParticipants, emptyTimeout: 60, departureTimeout: 20 });
		}
		token.addGrant({
			roomJoin: true,
			room: this.roomNameOf(params.roomId),
			canSubscribe: true,
			canPublish: true,
			canPublishSources: params.canScreenShare
				? [TrackSource.MICROPHONE, TrackSource.SCREEN_SHARE, TrackSource.SCREEN_SHARE_AUDIO]
				: [TrackSource.MICROPHONE],
			canPublishData: false,
			canUpdateOwnMetadata: false,
		});
		return await token.toJwt();
	}

	private async directEnsureRoom(roomId: string, maxParticipants: number): Promise<void> {
		await this.requireRoomService().createRoom({
			name: this.roomNameOf(roomId),
			emptyTimeout: 60,
			departureTimeout: 20,
			maxParticipants,
		});
	}

	@bindThis
	public async ensureRoom(roomId: string, maxParticipants: number): Promise<void> {
		if (!this.hasRelayConfiguration || !this.relay) return this.directEnsureRoom(roomId, maxParticipants);
		const relay = this.relay;
		const storage = relay.storage;
		const lock = this.isDirectEnabled ? storage.directLock.bind(storage) : storage.lock.bind(storage);
		await lock(`allocation:${roomId}`, async () => {
			const direct = await storage.read<DirectCall>(`direct:${roomId}`);
			const call = await relay.get(roomId);
			if (call && call.state !== 'ended') {
				await relay.ensure(roomId, maxParticipants);
				return;
			}
			if (!this.isDirectEnabled && direct && direct.state !== 'ended') {
				if (await this.retainedRoomExists(roomId, direct) !== false) throw new VoiceRelayError('PROVIDER_UNAVAILABLE');
				await storage.write(`direct:${roomId}`, { ...direct, state: 'ended' });
				await relay.ensure(roomId, maxParticipants);
				return;
			}
			const local = direct?.state === 'pending' ? undefined : await this.localRoom(roomId);
			if (direct?.state === 'pending' || local) {
				const slots = direct?.state === 'pending' || direct?.state === 'active' ? direct.slots : local?.maxParticipants ?? maxParticipants;
				await this.directEnsureRoom(roomId, slots);
				await storage.write(`direct:${roomId}`, { generation: direct?.generation ?? randomUUID(), state: 'active', slots, server: direct?.server ?? this.directServer() });
				return;
			}
			if (direct?.state === 'active' && !this.isDirectEnabled) throw new VoiceRelayError('PROVIDER_UNAVAILABLE');
			if (direct?.state === 'active') await storage.write(`direct:${roomId}`, { ...direct, state: 'ended' });
			if (!this.isDirectEnabled || (this.preferRelay && relay.isEnabled)) {
				await relay.ensure(roomId, maxParticipants);
				return;
			}
			const next: DirectCall = { generation: randomUUID(), state: 'pending', slots: maxParticipants, server: this.directServer() };
			await storage.write(`direct:${roomId}`, next);
			await this.directEnsureRoom(roomId, maxParticipants);
			next.state = 'active';
			await storage.write(`direct:${roomId}`, next);
		});
	}

	private async directListParticipants(roomId: string): Promise<LiveKitParticipant[]> {
		let participants;
		try {
			participants = await this.requireRoomService().listParticipants(this.roomNameOf(roomId));
		} catch (err) {
			if (isNotFound(err)) return [];
			throw err;
		}

		const result: LiveKitParticipant[] = [];
		// LiveKit の一覧順は毎回変わりうる。参加した順に固定し、同じ秒なら identity で揃える。
		for (const participant of [...participants].sort((a, b) => a.joinedAt < b.joinedAt ? -1 : a.joinedAt > b.joinedAt ? 1 : a.identity.localeCompare(b.identity))) {
			const userId = userIdOfMetadata(participant.metadata);
			if (userId == null) continue;
			const micTrack = participant.tracks.find(track => track.source === TrackSource.MICROPHONE);
			result.push({
				identity: participant.identity,
				userId,
				...reportedVoiceStatus({
					// 届いているマイクの音は、本人の「切った」という申告より優先する (話しているのに切ったと見せて、誰が話しているか隠させない)
					micMuted: micTrack?.muted === false ? false : parseReportedBoolean(participant.attributes?.['cherrypick.micMuted']),
					deafened: parseReportedBoolean(participant.attributes?.['cherrypick.deafened']),
					recording: parseReportedBoolean(participant.attributes?.['cherrypick.recording']),
				}),
				screenSharing: participant.tracks.some(track => track.source === TrackSource.SCREEN_SHARE),
				// 空のソース一覧は LiveKit では全ソース許可を表す。
				canScreenShare: participant.permission?.canPublish === true && (participant.permission.canPublishSources.length === 0 || participant.permission.canPublishSources.some(source => source === TrackSource.SCREEN_SHARE || source === TrackSource.SCREEN_SHARE_AUDIO)),
				micTrackSid: micTrack?.sid ?? null,
			});
		}
		return result;
	}

	@bindThis
	public async listParticipants(roomId: string): Promise<LiveKitParticipant[]> {
		if (!this.hasRelayConfiguration || !this.relay || await this.isLocalRoom(roomId)) return this.directListParticipants(roomId);
		const result = await this.relay.participants(roomId);
		return result ?? (this.isDirectEnabled ? this.directListParticipants(roomId) : []);
	}

	private async directSetParticipantStatus(roomId: string, identity: string, sessionId: string, status: { micMuted: boolean; deafened: boolean; recording?: boolean }): Promise<boolean> {
		const service = this.requireRoomService();
		const roomName = this.roomNameOf(roomId);
		try {
			const participant = await service.getParticipant(roomName, identity);
			if (participant.sid !== sessionId) return false;
			// LiveKit はセッションを指定して書けない (identity で書く) ので、書いた後に返るセッションでも確かめる。
			// 確かめてから書くまでに同じユーザーが入り直していれば、古いセッションの設定を新しいセッションに書いてしまっているので、
			// 書いた設定を消して (空の値は LiveKit で属性の削除) 報告の無い状態に戻し、受け付けたことにしない。
			// 消すまでのあいだに新しいセッションが報告した設定も消えうるが、どちらも二つの呼び出しのあいだだけのことで、次の報告で直る
			const updated = await service.updateParticipant(roomName, identity, {
				attributes: { 'cherrypick.micMuted': String(status.micMuted), 'cherrypick.deafened': String(status.deafened), 'cherrypick.recording': String(status.recording ?? false) },
			});
			if (updated.sid === sessionId) return true;
			await service.updateParticipant(roomName, identity, { attributes: { 'cherrypick.micMuted': '', 'cherrypick.deafened': '', 'cherrypick.recording': '' } });
			return false;
		} catch (err) {
			if (isNotFound(err)) return false;
			throw err;
		}
	}

	/** Reported UI settings, scoped to the connected participant session. */
	@bindThis
	public async setParticipantStatus(roomId: string, identity: string, sessionId: string, status: { micMuted: boolean; deafened: boolean; recording?: boolean }): Promise<boolean> {
		if (!this.hasRelayConfiguration || !this.relay || await this.isLocalRoom(roomId)) return this.directSetParticipantStatus(roomId, identity, sessionId, status);
		const accepted = await this.relay.participant(roomId, 'status', { identity, sessionId, ...status });
		return accepted ?? (this.isDirectEnabled ? this.directSetParticipantStatus(roomId, identity, sessionId, status) : false);
	}

	private async directRemoveParticipant(roomId: string, identity: string): Promise<void> {
		const roomService = this.syncRoomService();
		if (roomService == null) return;
		try {
			await roomService.removeParticipant(this.roomNameOf(roomId), identity);
		} catch (err) {
			if (isNotFound(err)) return;
			throw err;
		}
	}

	private async removeFromSfu(roomId: string, identity: string): Promise<void> {
		if (this.isDirectEnabled && !this.hasRelayConfiguration) {
			await this.directRemoveParticipant(roomId, identity);
			return;
		}
		if (!this.relay) {
			await this.directRemoveParticipant(roomId, identity);
			return;
		}
		const relay = this.relay;
		const storage = relay.storage;
		const lock = this.isDirectEnabled ? storage.directLock.bind(storage) : storage.lock.bind(storage);
		await lock(`allocation:${roomId}`, async () => {
			const call = await relay.get(roomId);
			if (call && call.state !== 'ended') {
				if (await relay.participant(roomId, 'kick', { identity }) == null) throw new VoiceRelayError('PROVIDER_UNAVAILABLE');
				return;
			}
			if (this.isDirectEnabled) {
				await this.directRemoveParticipant(roomId, identity);
				return;
			}
			const direct = await storage.read<DirectCall>(`direct:${roomId}`);
			if (direct && direct.state !== 'ended') {
				if (await this.retainedRoomExists(roomId, direct) !== false) throw new VoiceRelayError('PROVIDER_UNAVAILABLE');
			} else if (!direct && this.retainedLivekits().length > 0) {
				// Legacy direct rooms may predate allocation records.
				if (await this.retainedRoomExists(roomId, { generation: '', state: 'active', slots: 0 }) !== false) throw new VoiceRelayError('PROVIDER_UNAVAILABLE');
			}
		});
	}

	@bindThis
	public async removeParticipant(roomId: string, identity: string): Promise<void> {
		if (!this.isEnabled) return;
		if (!this.db) {
			await this.removeFromSfu(roomId, identity);
			return;
		}
		return this.withDirectTokenLock(roomId, identity, async (runner, digest) => {
			// Commit revocation before invoking either SFU; failed removal remains pending.
			await runner.query('INSERT INTO voice_token_generation(room_id,identity_digest,generation,pending) VALUES($1,$2,$3,true) ON CONFLICT(room_id,identity_digest) DO UPDATE SET generation=EXCLUDED.generation,pending=true', [roomId, digest, randomUUID()]);
			await this.removeFromSfu(roomId, identity);
			await runner.query('UPDATE voice_token_generation SET pending=false WHERE room_id=$1 AND identity_digest=$2', [roomId, digest]);
		});
	}

	private async directMuteMicrophone(roomId: string, identity: string): Promise<void> {
		const participant = (await this.directListParticipants(roomId)).find(p => p.identity === identity);
		if (participant?.micTrackSid == null) return;
		try {
			await this.requireRoomService().mutePublishedTrack(this.roomNameOf(roomId), identity, participant.micTrackSid, true);
			await this.requireRoomService().updateParticipant(this.roomNameOf(roomId), identity, { attributes: { 'cherrypick.micMuted': 'true' } });
		} catch (err) {
			// 一覧を読んだ後に抜けた (トラックや参加者がもう無い) なら、切るものは残っていない
			if (isNotFound(err)) return;
			throw err;
		}
	}

	@bindThis
	public async muteMicrophone(roomId: string, identity: string): Promise<void> {
		if (!this.hasRelayConfiguration || !this.relay || await this.isLocalRoom(roomId)) return this.directMuteMicrophone(roomId, identity);
		const accepted = await this.relay.participant(roomId, 'mute', { identity });
		if (accepted == null && this.isDirectEnabled) await this.directMuteMicrophone(roomId, identity);
	}

	private async directDeleteRoom(roomId: string): Promise<void> {
		const roomService = this.syncRoomService();
		if (roomService == null) return;
		try {
			await roomService.deleteRoom(this.roomNameOf(roomId));
		} catch (err) {
			if (isNotFound(err)) return;
			throw err;
		}
	}

	@bindThis
	public async deleteRoom(roomId: string): Promise<void> {
		if (!this.hasRelayConfiguration || !this.relay) return this.directDeleteRoom(roomId);
		const relay = this.relay;
		const storage = relay.storage;
		const lock = this.isDirectEnabled ? storage.directLock.bind(storage) : storage.lock.bind(storage);
		await lock(`allocation:${roomId}`, async () => {
			const call = await relay.get(roomId);
			if (call && call.state !== 'ended') await relay.end(roomId);
			if (this.isDirectEnabled) {
				await this.directDeleteRoom(roomId);
				const direct = await storage.read<DirectCall>(`direct:${roomId}`);
				if (direct) await storage.write(`direct:${roomId}`, { ...direct, state: 'ended' });
			}
		});
	}

	@bindThis
	public async receiveWebhook(body: string, authHeader: string | undefined): Promise<WebhookEvent> {
		const { apiKey, apiSecret } = this.requireConfig();
		return await new WebhookReceiver(apiKey, apiSecret).receive(body, authHeader);
	}

	@bindThis
	public async withRtcAdmission<T>(
		rawUrl: string,
		connect: (route: RelayRtc | null) => Promise<T>,
		remoteAddress = 'unknown',
		authorize?: (roomId: string, participant: RtcParticipant) => Promise<boolean>,
	): Promise<T> {
		const input = new URL(rawUrl, this.config.url);
		const token = input.searchParams.get('access_token');
		if (!token || token.length > 16384 || input.searchParams.getAll('access_token').length !== 1) throw new VoiceRelayError('FORBIDDEN', 403);
		const authorizeToken = async (roomId: string): Promise<void> => {
			if (!authorize) return;
			const participant = participantOfVerifiedToken(token);
			if (!participant || !await authorize(roomId, participant)) throw new VoiceRelayError('FORBIDDEN', 403);
		};
		const active = this.resolveConfig();
		if (active) {
			let roomId: string | null = null;
			try {
				const claims = await verifyLiveKitToken(token, active, active.verificationKeys);
				roomId = typeof claims.video?.room === 'string' && claims.video.roomJoin === true ? this.roomIdOf(claims.video.room) : null;
			} catch {
				// Not a valid local LiveKit token; fall through to relay admission if configured.
			}
			if (roomId) {
				const participant = participantOfVerifiedToken(token);
				let generation: unknown;
				try {
					const payload = JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString());
					generation = JSON.parse(payload.metadata).voiceSessionGeneration;
				} catch {
					// Malformed metadata
				}
				if (!participant || typeof generation !== 'string') throw new VoiceRelayError('FORBIDDEN', 403);
				const id = roomId;
				return this.withDirectTokenLock(id, participant.identity, async (runner, digest) => {
					const current = await this.currentDirectGeneration(runner, id, digest);
					if (current.pending || generation !== current.generation) throw new VoiceRelayError('FORBIDDEN', 403);
					await authorizeToken(id);
					if (!this.hasRelayConfiguration || !this.relay) {
						if (!await this.localRoom(id)) await this.directEnsureRoom(id, this.meta?.voiceCallMaxParticipants ?? 10);
						return connect(null);
					}
					const relay = this.relay;
					return relay.storage.directLock(`allocation:${id}`, async () => {
						const remote = await relay.get(id);
						const direct = await relay.storage.read<DirectCall>(`direct:${id}`);
						if ((remote && remote.state !== 'ended') || direct?.state === 'ended') throw new VoiceRelayError('FORBIDDEN', 403);
						if (!await this.localRoom(id)) await this.directEnsureRoom(id, direct?.slots ?? this.meta?.voiceCallMaxParticipants ?? 10);
						return connect(null);
					});
				});
			}
		}
		if (!this.relay) throw new VoiceRelayError('FORBIDDEN', 403);
		const relay = this.relay;
		let budget = this.rtcIpBudget.get(remoteAddress);
		if (!budget || Date.now() - budget.started >= 60000) {
			budget = { started: Date.now(), count: 0 };
			if (this.rtcIpBudget.size >= 4096) this.rtcIpBudget.delete(this.rtcIpBudget.keys().next().value!);
			this.rtcIpBudget.set(remoteAddress, budget);
		}
		if (++budget.count > 600) throw new VoiceRelayError('RATE_LIMITED', 429);
		return withAdmission(relay.storage.pool, () => new VoiceRelayError('RATE_LIMITED', 429), async () => {
			const route = await relay.rtc(rawUrl);
			if (!route) throw new VoiceRelayError('FORBIDDEN', 403);
			return relay.storage.lock(`allocation:${route.roomId}`, async () => {
				const current = await relay.get(route.roomId);
				if (!current || current.state !== 'active' || current.generation !== route.generation || current.remoteId !== route.remoteId) throw new VoiceRelayError('FORBIDDEN', 403);
				await authorizeToken(route.roomId);
				return connect(route);
			});
		});
	}

	private resolveConfig(): ResolvedLiveKitConfig | null {
		return resolveLiveKitConfig(this.config, this.meta);
	}

	private syncRoomService(): RoomServiceClient | null {
		const active = this.resolveConfig();
		if (active == null) {
			this.roomService = null;
			this.cachedRoomServiceKey = null;
			return null;
		}
		const key = `${active.internalUrl}\0${active.apiKey}\0${active.apiSecret}`;
		if (this.roomService == null || this.cachedRoomServiceKey !== key) {
			this.roomService = new RoomServiceClient(active.internalUrl, active.apiKey, active.apiSecret);
			this.cachedRoomServiceKey = key;
		}
		return this.roomService;
	}

	private requireConfig(): ResolvedLiveKitConfig {
		const active = this.resolveConfig();
		if (active == null) throw new Error('voice calls are not configured');
		return active;
	}

	private requireRoomService(): RoomServiceClient {
		const roomService = this.syncRoomService();
		if (roomService == null) throw new Error('voice calls are not configured');
		return roomService;
	}
}

function isNotFound(err: unknown): boolean {
	return err instanceof TwirpError && (err.status === 404 || err.code === 'not_found');
}

/** トークンに付けたメタデータ (createJoinToken) からユーザーの id を取り出す。このサーバーが付けたものでなければ null */
export function userIdOfMetadata(metadata: string | undefined): string | null {
	if (!metadata) return null;
	try {
		const parsed: unknown = JSON.parse(metadata);
		if (typeof parsed === 'object' && parsed != null && 'userId' in parsed && typeof parsed.userId === 'string') {
			return parsed.userId;
		}
	} catch {
		// 他のクライアントが付けたメタデータは無視する
	}
	return null;
}

function parseReportedBoolean(value: string | undefined): boolean | undefined {
	return value === 'true' ? true : value === 'false' ? false : undefined;
}
