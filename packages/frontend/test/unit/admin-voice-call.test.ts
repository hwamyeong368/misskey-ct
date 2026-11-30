/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { cleanup, fireEvent, render, waitFor, within } from '@testing-library/vue';
import { defineComponent, h, ref, Suspense } from 'vue';
import { i18n } from '@/i18n.js';
import { provideMetadataReceiver } from '@/page.js';
import type { PageMetadata } from '@/page.js';
import AdminVoiceCall from '@/pages/admin/voice-call.vue';

type AdminMetaFixture = {
	voiceCallMaxParticipants: number;
	voiceCallLivekitSource: 'yaml' | 'custom' | 'disabled';
	voiceCallLivekitUrl: string | null;
	voiceCallLivekitApiKey: string | null;
	voiceCallLivekitApiSecretSet: boolean;
};

const mocks = vi.hoisted(() => ({
	apiWithDialog: vi.fn(),
	fetchInstance: vi.fn(),
	misskeyApi: vi.fn(),
}));

vi.mock('@/os.js', () => ({ apiWithDialog: mocks.apiWithDialog }));
vi.mock('@/instance.js', () => ({ fetchInstance: mocks.fetchInstance }));
vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: mocks.misskeyApi }));
vi.mock('@/components/MkFolder.vue', () => ({
	default: {
		props: ['defaultOpen'],
		template: '<section><h2><slot name="label" /></h2><slot /><slot name="footer" /></section>',
	},
}));
vi.mock('@/components/MkInput.vue', () => ({
	default: {
		props: ['modelValue', 'type', 'autocomplete', 'min', 'max', 'step'],
		emits: ['update:modelValue'],
		template: '<label><span><slot name="label" /></span><input :type="type" :value="modelValue" :min="min" :max="max" :step="step" @input="$emit(\'update:modelValue\', type === \'number\' ? Number($event.target.value) : $event.target.value)" /><slot name="caption" /></label>',
	},
}));
vi.mock('@/components/MkButton.vue', () => ({
	default: {
		props: ['disabled'],
		template: '<button type="button" :disabled="disabled"><slot /></button>',
	},
}));
vi.mock('@/components/MkSwitch.vue', () => ({
	default: {
		props: ['modelValue', 'accessible'],
		emits: ['update:modelValue'],
		template: '<label><input type="checkbox" :checked="modelValue" @change="$emit(\'update:modelValue\', $event.target.checked)" /><span><slot name="label" /><slot /></span></label>',
	},
}));
vi.mock('@/components/MkInfo.vue', () => ({
	default: {
		template: '<div role="note"><slot /></div>',
	},
}));
vi.mock('@/components/MkRadios.vue', () => ({
	default: {
		props: ['modelValue', 'options', 'vertical'],
		emits: ['update:modelValue'],
		template: '<label><span><slot name="label" /></span><select :value="modelValue" @change="$emit(\'update:modelValue\', $event.target.value)"><option v-for="option in options" :key="option.value" :value="option.value">{{ option.label }}</option></select></label>',
	},
}));

const stubs = {
	PageWithHeader: { template: '<main><slot /></main>' },
	SearchMarker: { template: '<div><slot /></div>' },
	SearchIcon: { template: '<span><slot /></span>' },
	SearchLabel: { template: '<span><slot /></span>' },
	SearchText: { template: '<span><slot /></span>' },
};

function createMeta(overrides: Partial<AdminMetaFixture> = {}): AdminMetaFixture {
	return {
		voiceCallMaxParticipants: 10,
		voiceCallLivekitSource: 'yaml',
		voiceCallLivekitUrl: null,
		voiceCallLivekitApiKey: null,
		voiceCallLivekitApiSecretSet: false,
		...overrides,
	};
}

async function mountPage(overrides: Partial<AdminMetaFixture> = {}) {
	mocks.misskeyApi.mockResolvedValue(createMeta(overrides));
	const metadata = ref<PageMetadata | null>(null);
	const view = render(defineComponent({
		setup() {
			provideMetadataReceiver(getter => {
				metadata.value = getter();
			});
			return () => h('div', [h(Suspense, null, { default: () => h(AdminVoiceCall) })]);
		},
	}), {
		global: { stubs },
	});

	await view.findByRole('heading', { name: i18n.ts._voiceCall.livekitTitle });
	const livekitSection = view.getByRole('heading', { name: i18n.ts._voiceCall.livekitTitle }).closest('section')!;
	const capacitySection = view.getByRole('heading', { name: i18n.ts._voiceCall.capacityTitle }).closest('section')!;
	return { ...view, metadata, livekitSection, capacitySection };
}

beforeEach(() => {
	mocks.apiWithDialog.mockReset().mockResolvedValue(undefined);
	mocks.fetchInstance.mockReset();
	mocks.misskeyApi.mockReset();
});

afterEach(() => {
	cleanup();
});

describe('admin voice call settings page', () => {
	test('registers call settings page metadata', async () => {
		const { metadata } = await mountPage();

		expect(mocks.misskeyApi).toHaveBeenCalledWith('admin/meta');
		expect(metadata.value).toEqual({
			title: i18n.ts._voiceCall.settings,
			icon: 'ti ti-phone',
		});
	});

	test('only shows LiveKit URL, API key, and API secret inputs when custom is selected', async () => {
		const { livekitSection } = await mountPage({
			voiceCallLivekitSource: 'yaml',
			voiceCallLivekitUrl: 'https://livekit.example',
			voiceCallLivekitApiKey: 'key-1',
		});

		expect(within(livekitSection).queryByLabelText(i18n.ts._voiceCall.livekitUrl, { exact: false })).toBeNull();
		expect(within(livekitSection).queryByLabelText(i18n.ts._voiceCall.livekitApiKey, { exact: false })).toBeNull();
		expect(within(livekitSection).queryByLabelText(i18n.ts._voiceCall.livekitApiSecret, { exact: false })).toBeNull();

		const sourceSelect = within(livekitSection).getByLabelText(i18n.ts._voiceCall.livekitSource, { exact: false });
		await fireEvent.update(sourceSelect, 'custom');

		const urlInput = within(livekitSection).getByLabelText(i18n.ts._voiceCall.livekitUrl, { exact: false }) as HTMLInputElement;
		const keyInput = within(livekitSection).getByLabelText(i18n.ts._voiceCall.livekitApiKey, { exact: false }) as HTMLInputElement;
		const secretInput = within(livekitSection).getByLabelText(i18n.ts._voiceCall.livekitApiSecret, { exact: false }) as HTMLInputElement;

		expect(urlInput.type).toBe('url');
		expect(urlInput.value).toBe('https://livekit.example');
		expect(keyInput.value).toBe('key-1');
		expect(secretInput.type).toBe('password');
		expect(secretInput.value).toBe('');

		await fireEvent.update(sourceSelect, 'disabled');

		expect(within(livekitSection).queryByLabelText(i18n.ts._voiceCall.livekitUrl, { exact: false })).toBeNull();
		expect(within(livekitSection).queryByLabelText(i18n.ts._voiceCall.livekitApiKey, { exact: false })).toBeNull();
		expect(within(livekitSection).queryByLabelText(i18n.ts._voiceCall.livekitApiSecret, { exact: false })).toBeNull();
	});

	test('clears API secret input after saving and shows configured indicator without displaying the secret', async () => {
		const { livekitSection } = await mountPage({
			voiceCallLivekitSource: 'yaml',
			voiceCallLivekitApiSecretSet: false,
		});

		expect(within(livekitSection).queryByText(i18n.ts._voiceCall.livekitSecretSaved)).toBeNull();

		const sourceSelect = within(livekitSection).getByLabelText(i18n.ts._voiceCall.livekitSource, { exact: false });
		await fireEvent.update(sourceSelect, 'custom');

		const urlInput = within(livekitSection).getByLabelText(i18n.ts._voiceCall.livekitUrl, { exact: false }) as HTMLInputElement;
		const keyInput = within(livekitSection).getByLabelText(i18n.ts._voiceCall.livekitApiKey, { exact: false }) as HTMLInputElement;
		const secretInput = within(livekitSection).getByLabelText(i18n.ts._voiceCall.livekitApiSecret, { exact: false }) as HTMLInputElement;

		await fireEvent.update(urlInput, 'https://livekit.example');
		await fireEvent.update(keyInput, 'lk-api-key');
		await fireEvent.update(secretInput, 'super-secret-value');

		const saveButton = await within(livekitSection).findByRole('button', { name: i18n.ts.save });
		await fireEvent.click(saveButton);

		await waitFor(() => expect(mocks.apiWithDialog).toHaveBeenCalledWith('admin/update-meta', {
			voiceCallLivekitSource: 'custom',
			voiceCallLivekitUrl: 'https://livekit.example',
			voiceCallLivekitApiKey: 'lk-api-key',
			voiceCallLivekitApiSecret: 'super-secret-value',
		}));
		await waitFor(() => expect(secretInput.value).toBe(''));

		expect(within(livekitSection).getByText(i18n.ts._voiceCall.livekitSecretSaved)).toBeTruthy();
		expect(within(livekitSection).getByText(i18n.ts._voiceCall.livekitApiSecretSet)).toBeTruthy();
		expect(livekitSection.textContent).not.toContain('super-secret-value');
		expect(mocks.fetchInstance).toHaveBeenCalledWith(true);
	});

	test('keeps saved API secret when secret input is left blank or whitespace-only', async () => {
		const { livekitSection } = await mountPage({
			voiceCallLivekitSource: 'custom',
			voiceCallLivekitUrl: 'https://livekit.example',
			voiceCallLivekitApiKey: 'old-key',
			voiceCallLivekitApiSecretSet: true,
		});

		expect(within(livekitSection).getByText(i18n.ts._voiceCall.livekitSecretSaved)).toBeTruthy();
		expect(within(livekitSection).getByText(i18n.ts._voiceCall.livekitApiSecretSet)).toBeTruthy();
		expect(within(livekitSection).queryByLabelText(i18n.ts._voiceCall.deleteLivekitSecret, { exact: false })).toBeNull();

		const keyInput = within(livekitSection).getByLabelText(i18n.ts._voiceCall.livekitApiKey, { exact: false }) as HTMLInputElement;
		const secretInput = within(livekitSection).getByLabelText(i18n.ts._voiceCall.livekitApiSecret, { exact: false }) as HTMLInputElement;
		expect(secretInput.value).toBe('');

		await fireEvent.update(keyInput, 'new-key');
		await fireEvent.update(secretInput, '   ');

		const saveButton = await within(livekitSection).findByRole('button', { name: i18n.ts.save });
		await fireEvent.click(saveButton);

		await waitFor(() => expect(mocks.apiWithDialog).toHaveBeenCalledWith('admin/update-meta', {
			voiceCallLivekitSource: 'custom',
			voiceCallLivekitUrl: 'https://livekit.example',
			voiceCallLivekitApiKey: 'new-key',
		}));
		await waitFor(() => expect(secretInput.value).toBe(''));
		expect(within(livekitSection).getByText(i18n.ts._voiceCall.livekitSecretSaved)).toBeTruthy();
	});

	test('deletes saved API secret when explicitly requested outside custom mode', async () => {
		const { livekitSection } = await mountPage({
			voiceCallLivekitSource: 'yaml',
			voiceCallLivekitApiSecretSet: true,
		});

		expect(within(livekitSection).getByText(i18n.ts._voiceCall.livekitSecretSaved)).toBeTruthy();

		const deleteSwitch = within(livekitSection).getByLabelText(i18n.ts._voiceCall.deleteLivekitSecret, { exact: false });
		await fireEvent.click(deleteSwitch);

		const saveButton = await within(livekitSection).findByRole('button', { name: i18n.ts.save });
		await fireEvent.click(saveButton);

		await waitFor(() => expect(mocks.apiWithDialog).toHaveBeenCalledWith('admin/update-meta', {
			voiceCallLivekitSource: 'yaml',
			voiceCallLivekitUrl: '',
			voiceCallLivekitApiKey: '',
			voiceCallLivekitApiSecret: null,
		}));
		await waitFor(() => expect(within(livekitSection).queryByText(i18n.ts._voiceCall.livekitSecretSaved)).toBeNull());
	});

	test('configures max participants within 1 to 51 and saves numeric value', async () => {
		const { capacitySection } = await mountPage({
			voiceCallMaxParticipants: 10,
		});

		const limitInput = within(capacitySection).getByLabelText(i18n.ts._voiceCall.capacityTitle, { exact: false }) as HTMLInputElement;
		expect(limitInput.type).toBe('number');
		expect(limitInput.min).toBe('1');
		expect(limitInput.max).toBe('51');
		expect(limitInput.value).toBe('10');

		await fireEvent.update(limitInput, '25');

		const saveButton = await within(capacitySection).findByRole('button', { name: i18n.ts.save });
		await fireEvent.click(saveButton);

		await waitFor(() => expect(mocks.apiWithDialog).toHaveBeenCalledWith('admin/update-meta', {
			voiceCallMaxParticipants: 25,
		}));
		expect(mocks.fetchInstance).toHaveBeenCalledWith(true);
	});
});
