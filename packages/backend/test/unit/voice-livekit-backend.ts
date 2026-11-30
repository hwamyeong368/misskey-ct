/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, describe, expect, test, vi } from 'vitest';
import { RoomServiceClient, TokenVerifier } from 'livekit-server-sdk';
import { LiveKitService, resolveLiveKitConfig } from '@/core/LiveKitService.js';
import { ChatVoiceService } from '@/core/ChatVoiceService.js';
import { MetaEntityService } from '@/core/entities/MetaEntityService.js';
import { ModerationLogService } from '@/core/ModerationLogService.js';
import { ModerationLogEntityService } from '@/core/entities/ModerationLogEntityService.js';
import { applyVoiceCallMetaDefaults } from '@/core/MetaService.js';
import AdminMetaEndpoint, { meta as adminMetaDef } from '@/server/api/endpoints/admin/meta.js';
import AdminUpdateMetaEndpoint, { meta as adminUpdateMetaDef } from '@/server/api/endpoints/admin/update-meta.js';
import type { Config } from '@/config.js';
import type { MiMeta } from '@/models/Meta.js';
import type { MiChatRoom } from '@/models/ChatRoom.js';
import type { MiLocalUser } from '@/models/User.js';
import type { AdsRepository, ModerationLogsRepository } from '@/models/_.js';
import type { IdService } from '@/core/IdService.js';
import type { UserEntityService } from '@/core/entities/UserEntityService.js';
import type { ChatRoomIconEntityService } from '@/core/entities/ChatRoomIconEntityService.js';
import type { SystemAccountService } from '@/core/SystemAccountService.js';
import type { KyunetTranslationSettingService } from '@/core/KyunetTranslationSettingService.js';

const YAML_LIVEKIT = {
	internalUrl: 'http://127.0.0.1:7880',
	apiKey: 'yaml-api-key',
	apiSecret: 'yaml-api-secret-0123456789abcdef',
};

const CUSTOM_LIVEKIT = {
	url: 'https://livekit.custom.example',
	apiKey: 'custom-api-key',
	apiSecret: 'custom-api-secret-0123456789abcdef',
};

function makeConfig(withYamlLivekit: boolean): Config {
	return {
		url: 'https://ct.example.test',
		version: '2026.10.1',
		publishTarballInsteadOfProvideRepositoryUrl: false,
		mediaProxy: 'https://ct.example.test/proxy',
		maxFileSize: 1024 * 1024,
		voiceCall: withYamlLivekit ? { livekit: { ...YAML_LIVEKIT } } : undefined,
	} as unknown as Config;
}

function makeMeta(overrides: Partial<MiMeta> = {}): MiMeta {
	return applyVoiceCallMetaDefaults({
		id: 'x',
		rootUserId: 'root',
		rootUser: null,
		name: 'CT Test',
		shortName: null,
		description: null,
		maintainerName: null,
		maintainerEmail: null,
		disableRegistration: true,
		langs: [],
		pinnedUsers: [],
		hiddenTags: [],
		blockedHosts: [],
		sensitiveWords: [],
		prohibitedWords: [],
		prohibitedWordsForNameOfUser: [],
		silencedHosts: [],
		mediaSilencedHosts: [],
		themeColor: null,
		mascotImageUrl: null,
		bannerUrl: null,
		backgroundImageUrl: null,
		logoImageUrl: null,
		iconUrl: null,
		app192IconUrl: null,
		app512IconUrl: null,
		serverErrorImageUrl: null,
		notFoundImageUrl: null,
		infoImageUrl: null,
		cacheRemoteFiles: false,
		cacheRemoteSensitiveFiles: true,
		emailRequiredForSignup: false,
		enableHcaptcha: false,
		hcaptchaSiteKey: null,
		hcaptchaSecretKey: null,
		enableMcaptcha: false,
		mcaptchaSitekey: null,
		mcaptchaSecretKey: null,
		mcaptchaInstanceUrl: null,
		enableRecaptcha: false,
		recaptchaSiteKey: null,
		recaptchaSecretKey: null,
		enableTurnstile: false,
		turnstileSiteKey: null,
		turnstileSecretKey: null,
		enableTestcaptcha: false,
		sensitiveMediaDetection: 'none',
		sensitiveMediaDetectionSensitivity: 'medium',
		setSensitiveFlagAutomatically: false,
		enableSensitiveMediaDetectionForVideos: false,
		sensitiveMediaDetectionApiUrl: null,
		sensitiveMediaDetectionApiKey: null,
		sensitiveMediaDetectionTimeout: 60000,
		sensitiveMediaDetectionMaxImagesPerRequest: 4,
		enableEmail: false,
		email: null,
		smtpSecure: false,
		smtpHost: null,
		smtpPort: null,
		smtpUser: null,
		smtpPass: null,
		enableServiceWorker: false,
		swPublicKey: null,
		swPrivateKey: null,
		deeplAuthKey: null,
		deeplIsPro: false,
		termsOfServiceUrl: null,
		repositoryUrl: null,
		feedbackUrl: null,
		impressumUrl: null,
		privacyPolicyUrl: null,
		inquiryUrl: null,
		defaultLightTheme: null,
		defaultDarkTheme: null,
		useObjectStorage: false,
		objectStorageBucket: null,
		objectStoragePrefix: null,
		objectStorageBaseUrl: null,
		objectStorageEndpoint: null,
		objectStorageRegion: null,
		objectStorageAccessKey: null,
		objectStorageSecretKey: null,
		objectStoragePort: null,
		objectStorageUseSSL: true,
		objectStorageUseProxy: true,
		objectStorageSetPublicRead: false,
		objectStorageS3ForcePathStyle: true,
		enableIpLogging: false,
		enableActiveEmailValidation: true,
		enableVerifymailApi: false,
		verifymailAuthKey: null,
		enableTruemailApi: false,
		truemailInstance: null,
		truemailAuthKey: null,
		enableChartsForRemoteUser: true,
		enableChartsForFederatedInstances: true,
		enableStatsForFederatedInstances: true,
		enableServerMachineStats: false,
		enableIdenticonGeneration: true,
		policies: {},
		serverRules: [],
		manifestJsonOverride: '{}',
		bannedEmailDomains: [],
		preservedUsernames: [],
		enableFanoutTimeline: true,
		enableFanoutTimelineDbFallback: true,
		perLocalUserUserTimelineCacheMax: 300,
		perRemoteUserUserTimelineCacheMax: 100,
		perUserHomeTimelineCacheMax: 300,
		perUserListTimelineCacheMax: 300,
		enableReactionsBuffering: false,
		notesPerOneAd: 0,
		urlPreviewEnabled: true,
		urlPreviewAllowRedirect: true,
		urlPreviewTimeout: 10000,
		urlPreviewMaximumContentLength: 1024 * 1024 * 10,
		urlPreviewRequireContentLength: false,
		urlPreviewSummaryProxyUrl: null,
		urlPreviewUserAgent: null,
		urlPreviewSensitiveList: [],
		trustedLinkUrlPatterns: [],
		federation: 'all',
		federationHosts: [],
		enableRemoteVoiceCall: false,
		voiceCallMaxRecordingConversions: 2,
		ugcVisibilityForVisitor: 'local',
		googleAnalyticsMeasurementId: null,
		deliverSuspendedSoftware: [],
		singleUserMode: false,
		proxyRemoteFiles: true,
		signToActivityPubGet: true,
		allowExternalApRedirect: true,
		enableRemoteNotesCleaning: false,
		remoteNotesCleaningMaxProcessingDurationInMinutes: 60,
		remoteNotesCleaningExpiryDaysForEachNotes: 90,
		showRoleBadgesOfRemoteUsers: false,
		clientOptions: {
			entrancePageStyle: 'classic',
			showTimelineForVisitor: false,
			showActivitiesForVisitor: false,
		},
		...overrides,
	} as MiMeta);
}

function makeMetaEntityService(config: Config, meta: MiMeta): MetaEntityService {
	const queryBuilder = {
		where: () => queryBuilder,
		andWhere: () => queryBuilder,
		getMany: async () => [],
	};
	const adsRepository = {
		createQueryBuilder: () => queryBuilder,
	} as unknown as AdsRepository;
	const systemAccountService = {
		fetch: async () => ({ id: 'proxy-id', username: 'instance.actor' }),
	} as unknown as SystemAccountService;
	const kyunetTranslationSettingService = {
		isAvailable: () => false,
		isImageAvailable: () => false,
	} as unknown as KyunetTranslationSettingService;

	return new MetaEntityService(
		config,
		meta,
		adsRepository,
		systemAccountService,
		kyunetTranslationSettingService,
	);
}

afterEach(() => {
	vi.restoreAllMocks();
});

describe('LiveKit backend selection', () => {
	test('uses yaml settings when source is yaml or meta is absent, and stays disabled when unconfigured', async () => {
		const unconfigured = new LiveKitService(makeConfig(false));
		expect(unconfigured.isEnabled).toBe(false);
		expect(unconfigured.getActiveSource()).toBeNull();
		await expect(unconfigured.createJoinToken({
			roomId: 'room1',
			identity: 'https://ct.example.test/users/u1',
			userId: 'u1',
			canScreenShare: false,
		})).rejects.toThrow('voice calls are not configured');

		const yamlOnly = new LiveKitService(makeConfig(true), makeMeta({ voiceCallLivekitSource: 'yaml' }));
		expect(yamlOnly.isEnabled).toBe(true);
		expect(yamlOnly.getActiveSource()).toBe('yaml');
		expect(yamlOnly.getInternalUrl()).toBe(YAML_LIVEKIT.internalUrl);
		expect(yamlOnly.getPublicUrl()).toBe('https://ct.example.test/livekit');

		const token = await yamlOnly.createJoinToken({
			roomId: 'room1',
			identity: 'https://ct.example.test/users/u1',
			userId: 'u1',
			canScreenShare: false,
		});
		const verified = await new TokenVerifier(YAML_LIVEKIT.apiKey, YAML_LIVEKIT.apiSecret).verify(token);
		expect(verified.sub).toBe('https://ct.example.test/users/u1');
		expect(verified.video?.room).toBe('chatRoom:room1');
	});

	test('uses custom meta credentials and public URL when source is custom even without yaml config', async () => {
		const meta = makeMeta({
			voiceCallLivekitSource: 'custom',
			voiceCallLivekitUrl: CUSTOM_LIVEKIT.url,
			voiceCallLivekitApiKey: CUSTOM_LIVEKIT.apiKey,
			voiceCallLivekitApiSecret: CUSTOM_LIVEKIT.apiSecret,
			voiceCallMaxParticipants: 25,
		});
		const liveKitService = new LiveKitService(makeConfig(false), meta);

		expect(liveKitService.isEnabled).toBe(true);
		expect(liveKitService.getActiveSource()).toBe('custom');
		expect(liveKitService.getInternalUrl()).toBe(CUSTOM_LIVEKIT.url);
		expect(liveKitService.getPublicUrl()).toBe('https://ct.example.test/livekit');

		const createRoomSpy = vi.spyOn(RoomServiceClient.prototype, 'createRoom').mockResolvedValue({} as any);
		const chatVoiceService = new ChatVoiceService(
			{} as any,
			{} as any,
			{} as any,
			{} as any,
			meta,
			liveKitService,
			{} as any,
			{} as any,
			{} as any,
			{} as any,
			{} as any,
			{} as any,
			{ getLogger: () => ({ warn: vi.fn() }) } as any,
		);

		const credentials = await chatVoiceService.issueJoinToken(
			{ id: 'u1', host: null, uri: null } as unknown as MiLocalUser,
			{ id: 'room1' } as unknown as MiChatRoom,
			true,
		);

		expect(credentials.url).toBe('https://ct.example.test/livekit');
		expect(credentials.iceServers).toBeNull();
		expect(createRoomSpy).toHaveBeenCalledWith(expect.objectContaining({
			name: 'chatRoom:room1',
			maxParticipants: 25,
		}));

		const verified = await new TokenVerifier(CUSTOM_LIVEKIT.apiKey, CUSTOM_LIVEKIT.apiSecret).verify(credentials.token);
		expect(verified.sub).toBe('https://ct.example.test/users/u1');
		expect(verified.video?.room).toBe('chatRoom:room1');
		await expect(new TokenVerifier(YAML_LIVEKIT.apiKey, YAML_LIVEKIT.apiSecret).verify(credentials.token)).rejects.toThrow();
	});

	test('disables LiveKit when source is disabled or custom settings are incomplete, and reacts to runtime meta updates', () => {
		const config = makeConfig(true);
		const meta = makeMeta({ voiceCallLivekitSource: 'disabled' });
		const liveKitService = new LiveKitService(config, meta);

		expect(liveKitService.isEnabled).toBe(false);
		expect(liveKitService.getActiveSource()).toBeNull();

		// Incomplete custom config remains disabled
		meta.voiceCallLivekitSource = 'custom';
		meta.voiceCallLivekitUrl = CUSTOM_LIVEKIT.url;
		meta.voiceCallLivekitApiKey = CUSTOM_LIVEKIT.apiKey;
		meta.voiceCallLivekitApiSecret = null;
		expect(liveKitService.isEnabled).toBe(false);

		// Invalid custom URL protocol remains disabled
		meta.voiceCallLivekitUrl = 'wss://livekit.custom.example';
		meta.voiceCallLivekitApiSecret = CUSTOM_LIVEKIT.apiSecret;
		expect(liveKitService.isEnabled).toBe(false);

		// Valid custom config activates immediately
		meta.voiceCallLivekitUrl = CUSTOM_LIVEKIT.url;
		expect(liveKitService.isEnabled).toBe(true);
		expect(liveKitService.getActiveSource()).toBe('custom');
		expect(liveKitService.getInternalUrl()).toBe(CUSTOM_LIVEKIT.url);

		// Switching back to yaml restores yaml config
		meta.voiceCallLivekitSource = 'yaml';
		expect(liveKitService.isEnabled).toBe(true);
		expect(liveKitService.getActiveSource()).toBe('yaml');
		expect(liveKitService.getInternalUrl()).toBe(YAML_LIVEKIT.internalUrl);
	});

	test('resolveLiveKitConfig handles missing meta and trims custom fields', () => {
		expect(resolveLiveKitConfig(makeConfig(false), undefined)).toBeNull();
		expect(resolveLiveKitConfig(makeConfig(true), undefined)).toEqual({
			source: 'yaml',
			...YAML_LIVEKIT,
		});
		expect(resolveLiveKitConfig(makeConfig(false), {
			voiceCallLivekitSource: 'custom',
			voiceCallLivekitUrl: `  ${CUSTOM_LIVEKIT.url}  `,
			voiceCallLivekitApiKey: `  ${CUSTOM_LIVEKIT.apiKey}  `,
			voiceCallLivekitApiSecret: `  ${CUSTOM_LIVEKIT.apiSecret}  `,
		})).toEqual({
			source: 'custom',
			internalUrl: CUSTOM_LIVEKIT.url,
			apiKey: CUSTOM_LIVEKIT.apiKey,
			apiSecret: CUSTOM_LIVEKIT.apiSecret,
		});
	});
});

describe('Meta exposure, validation, and secret masking', () => {
	test('MetaEntityService exposes only url and source in public meta and never exposes secrets', async () => {
		const meta = makeMeta({
			voiceCallLivekitSource: 'custom',
			voiceCallLivekitUrl: CUSTOM_LIVEKIT.url,
			voiceCallLivekitApiKey: CUSTOM_LIVEKIT.apiKey,
			voiceCallLivekitApiSecret: CUSTOM_LIVEKIT.apiSecret,
		});
		const service = makeMetaEntityService(makeConfig(false), meta);

		const lite = await service.pack();
		expect(lite.voiceCallLivekitSource).toBe('custom');
		expect(lite.voiceCallLivekitUrl).toBe(CUSTOM_LIVEKIT.url);
		expect('voiceCallLivekitApiKey' in lite).toBe(false);
		expect('voiceCallLivekitApiSecret' in lite).toBe(false);
		expect('voiceCallLivekitApiSecretSet' in lite).toBe(false);
		expect(JSON.stringify(lite)).not.toContain(CUSTOM_LIVEKIT.apiKey);
		expect(JSON.stringify(lite)).not.toContain(CUSTOM_LIVEKIT.apiSecret);

		const detailed = await service.packDetailed();
		expect(detailed.features?.voiceCall).toBe(true);
		expect(JSON.stringify(detailed)).not.toContain(CUSTOM_LIVEKIT.apiKey);
		expect(JSON.stringify(detailed)).not.toContain(CUSTOM_LIVEKIT.apiSecret);

		// When switched away from custom, public meta hides stale custom URL and updates voiceCall feature flag
		meta.voiceCallLivekitSource = 'disabled';
		const disabledDetailed = await service.packDetailed();
		expect(disabledDetailed.voiceCallLivekitSource).toBe('disabled');
		expect(disabledDetailed.voiceCallLivekitUrl).toBeNull();
		expect(disabledDetailed.features?.voiceCall).toBe(false);
	});

	test('admin/meta masks voiceCallLivekitApiSecret as a boolean flag', async () => {
		expect(adminMetaDef.requireAdmin).toBe(true);
		expect(adminUpdateMetaDef.requireAdmin).toBe(true);

		const storedMeta = makeMeta({
			voiceCallMaxParticipants: 20,
			voiceCallLivekitSource: 'custom',
			voiceCallLivekitUrl: CUSTOM_LIVEKIT.url,
			voiceCallLivekitApiKey: CUSTOM_LIVEKIT.apiKey,
			voiceCallLivekitApiSecret: CUSTOM_LIVEKIT.apiSecret,
		});
		const endpoint = new AdminMetaEndpoint(
			makeConfig(false),
			{ fetch: vi.fn(async () => storedMeta) } as any,
			{ fetch: vi.fn(async () => ({ id: 'proxy-id', username: 'instance.actor' })) } as any,
		);

		const res = await endpoint.exec({}, { id: 'admin' } as any, null);
		expect(res.voiceCallMaxParticipants).toBe(20);
		expect(res.voiceCallLivekitSource).toBe('custom');
		expect(res.voiceCallLivekitUrl).toBe(CUSTOM_LIVEKIT.url);
		expect(res.voiceCallLivekitApiKey).toBe(CUSTOM_LIVEKIT.apiKey);
		expect(res.voiceCallLivekitApiSecretSet).toBe(true);
		expect('voiceCallLivekitApiSecret' in res).toBe(false);
		expect(JSON.stringify(res)).not.toContain(CUSTOM_LIVEKIT.apiSecret);

		storedMeta.voiceCallLivekitApiSecret = null;
		const resWithoutSecret = await endpoint.exec({}, { id: 'admin' } as any, null);
		expect(resWithoutSecret.voiceCallLivekitApiSecretSet).toBe(false);
	});

	test('admin/update-meta validates participant limits and custom LiveKit settings while preserving omitted secrets', async () => {
		const current = makeMeta({
			voiceCallLivekitSource: 'custom',
			voiceCallLivekitUrl: CUSTOM_LIVEKIT.url,
			voiceCallLivekitApiKey: CUSTOM_LIVEKIT.apiKey,
			voiceCallLivekitApiSecret: CUSTOM_LIVEKIT.apiSecret,
		});
		const metaService = {
			fetch: vi.fn(async () => ({ ...current })),
			update: vi.fn(async (set: Partial<MiMeta>, validate?: (value: MiMeta | undefined) => void) => {
				validate?.(current);
				Object.assign(current, set);
				return { ...current };
			}),
		};
		const moderationLogService = { log: vi.fn() };
		const endpoint = new AdminUpdateMetaEndpoint(current, metaService as any, moderationLogService as any);

		// Rejects out-of-range or non-integer participant limits
		for (const limit of [0, 52, 1.5]) {
			await expect(endpoint.exec({ voiceCallMaxParticipants: limit }, { id: 'admin' } as any, null)).rejects.toMatchObject({ code: 'INVALID_PARAM' });
		}
		for (const limit of [1, 10, 25, 51]) {
			await endpoint.exec({ voiceCallMaxParticipants: limit }, { id: 'admin' } as any, null);
			expect(current.voiceCallMaxParticipants).toBe(limit);
		}

		// Preserves saved secret when omitted while updating URL
		await endpoint.exec({ voiceCallLivekitUrl: 'https://new-livekit.example' }, { id: 'admin' } as any, null);
		expect(current.voiceCallLivekitUrl).toBe('https://new-livekit.example');
		expect(current.voiceCallLivekitApiSecret).toBe(CUSTOM_LIVEKIT.apiSecret);

		// Rejects clearing secret or unsafe URLs while source is custom
		await expect(endpoint.exec({ voiceCallLivekitApiSecret: null }, { id: 'admin' } as any, null)).rejects.toMatchObject({ code: 'INVALID_PARAM' });
		await expect(endpoint.exec({ voiceCallLivekitApiSecret: '   ' }, { id: 'admin' } as any, null)).rejects.toMatchObject({ code: 'INVALID_PARAM' });
		await expect(endpoint.exec({ voiceCallLivekitUrl: 'https://key:secret@livekit.example' }, { id: 'admin' } as any, null)).rejects.toMatchObject({ code: 'INVALID_PARAM' });
		await expect(endpoint.exec({ voiceCallLivekitUrl: 'https://livekit.example?token=1' }, { id: 'admin' } as any, null)).rejects.toMatchObject({ code: 'INVALID_PARAM' });
		await expect(endpoint.exec({ voiceCallLivekitUrl: 'wss://livekit.example' }, { id: 'admin' } as any, null)).rejects.toMatchObject({ code: 'INVALID_PARAM' });

		// Allows disabling and clearing the stored secret
		await endpoint.exec({ voiceCallLivekitSource: 'disabled', voiceCallLivekitApiSecret: null }, { id: 'admin' } as any, null);
		expect(current.voiceCallLivekitSource).toBe('disabled');
		expect(current.voiceCallLivekitApiSecret).toBeNull();
	});

	test('moderation logs redact LiveKit API key and secret on write and read', async () => {
		const rows: Array<{ id: string; userId: string; type: string; info: Record<string, unknown> }> = [];
		const repository = {
			insert: vi.fn(async (row: { id: string; userId: string; type: string; info: Record<string, unknown> }) => {
				rows.push(row);
			}),
		} as unknown as ModerationLogsRepository;
		const idService = {
			gen: () => `log-${rows.length + 1}`,
			parse: () => ({ date: new Date('2026-11-30T00:00:00.000Z') }),
		} as unknown as IdService;
		const logService = new ModerationLogService(repository, idService);
		const entityService = new ModerationLogEntityService(
			repository,
			{ pack: async () => ({ id: 'admin' }) } as unknown as UserEntityService,
			idService,
			{ packDeletedRoom: (info: Record<string, unknown>) => info } as unknown as ChatRoomIconEntityService,
		);

		const rawInfo = {
			before: {
				voiceCallLivekitApiKey: null,
				voiceCallLivekitApiSecret: CUSTOM_LIVEKIT.apiSecret,
			},
			after: {
				voiceCallLivekitApiKey: CUSTOM_LIVEKIT.apiKey,
				voiceCallLivekitApiSecret: 'rotated-livekit-secret-value',
			},
		};

		await logService.log({ id: 'admin' }, 'updateServerSettings', rawInfo);
		const stored = rows[0];
		const packed = await entityService.pack({ ...stored, user: null, info: rawInfo } as any);

		expect(stored.info).toEqual({
			before: {
				voiceCallLivekitApiKey: null,
				voiceCallLivekitApiSecret: '(set)',
			},
			after: {
				voiceCallLivekitApiKey: '(set)',
				voiceCallLivekitApiSecret: '(changed)',
			},
		});
		expect(packed.info).toEqual(stored.info);
		for (const result of [stored, packed]) {
			const serialized = JSON.stringify(result);
			expect(serialized).not.toContain(CUSTOM_LIVEKIT.apiKey);
			expect(serialized).not.toContain(CUSTOM_LIVEKIT.apiSecret);
			expect(serialized).not.toContain('rotated-livekit-secret-value');
		}
	});
});
