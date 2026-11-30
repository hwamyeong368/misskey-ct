<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<PageWithHeader :actions="headerActions" :tabs="headerTabs">
	<div class="_spacer" style="--MI_SPACER-w: 700px; --MI_SPACER-min: 16px; --MI_SPACER-max: 32px;">
		<SearchMarker path="/admin/voice-call" :label="i18n.ts._voiceCall.settings" :keywords="['call', 'voice', 'livekit', '통화', '通話']" icon="ti ti-phone">
			<div class="_gaps_m">
				<SearchMarker :keywords="['livekit', 'voice', 'call']">
					<MkFolder :defaultOpen="true">
						<template #icon><SearchIcon><i class="ti ti-phone"></i></SearchIcon></template>
						<template #label><SearchLabel>{{ i18n.ts._voiceCall.livekitTitle }}</SearchLabel></template>
						<template v-if="livekitForm.savedState.voiceCallLivekitSource === 'yaml'" #suffix>{{ i18n.ts._voiceCall.livekitSourceYaml }}</template>
						<template v-else-if="livekitForm.savedState.voiceCallLivekitSource === 'custom'" #suffix>{{ i18n.ts._voiceCall.livekitSourceCustom }}</template>
						<template v-else #suffix>{{ i18n.ts._voiceCall.livekitSourceDisabled }}</template>
						<template v-if="livekitForm.modified.value" #footer>
							<MkFormFooter :form="livekitForm"/>
						</template>

						<div class="_gaps">
							<MkInfo>{{ i18n.ts._voiceCall.livekitDescription }}</MkInfo>

							<SearchMarker :keywords="['livekit', 'source']">
								<MkRadios
									v-model="livekitForm.state.voiceCallLivekitSource"
									:options="livekitSourceOptions"
									vertical
								>
									<template #label><SearchLabel>{{ i18n.ts._voiceCall.livekitSource }}</SearchLabel><span v-if="livekitForm.modifiedStates.voiceCallLivekitSource" class="_modified">{{ i18n.ts.modified }}</span></template>
								</MkRadios>
							</SearchMarker>

							<template v-if="livekitForm.state.voiceCallLivekitSource === 'custom'">
								<SearchMarker :keywords="['livekit', 'url']">
									<MkInput v-model="livekitForm.state.voiceCallLivekitUrl" type="url">
										<template #prefix><i class="ti ti-link"></i></template>
										<template #label><SearchLabel>{{ i18n.ts._voiceCall.livekitUrl }}</SearchLabel><span v-if="livekitForm.modifiedStates.voiceCallLivekitUrl" class="_modified">{{ i18n.ts.modified }}</span></template>
									</MkInput>
								</SearchMarker>

								<SearchMarker :keywords="['livekit', 'api', 'key']">
									<MkInput v-model="livekitForm.state.voiceCallLivekitApiKey" autocomplete="off">
										<template #prefix><i class="ti ti-key"></i></template>
										<template #label><SearchLabel>{{ i18n.ts._voiceCall.livekitApiKey }}</SearchLabel><span v-if="livekitForm.modifiedStates.voiceCallLivekitApiKey" class="_modified">{{ i18n.ts.modified }}</span></template>
									</MkInput>
								</SearchMarker>

								<SearchMarker :keywords="['livekit', 'api', 'secret']">
									<MkInput v-model="livekitForm.state.voiceCallLivekitApiSecret" type="password" autocomplete="new-password">
										<template #prefix><i class="ti ti-key"></i></template>
										<template #label><SearchLabel>{{ i18n.ts._voiceCall.livekitApiSecret }}</SearchLabel> <span v-if="livekitSecretSet" class="_beta">{{ i18n.ts._voiceCall.livekitApiSecretSet }}</span><span v-if="livekitForm.modifiedStates.voiceCallLivekitApiSecret" class="_modified">{{ i18n.ts.modified }}</span></template>
										<template #caption><SearchText>{{ i18n.ts._voiceCall.livekitSecretHelp }}</SearchText></template>
									</MkInput>
								</SearchMarker>
							</template>

							<MkSwitch v-if="livekitSecretSet && livekitForm.state.voiceCallLivekitSource !== 'custom'" v-model="livekitForm.state.clearSecret" accessible>
								<template #label>{{ i18n.ts._voiceCall.deleteLivekitSecret }}<span v-if="livekitForm.modifiedStates.clearSecret" class="_modified">{{ i18n.ts.modified }}</span></template>
							</MkSwitch>

							<MkInfo v-if="livekitSecretSet">{{ i18n.ts._voiceCall.livekitSecretSaved }}</MkInfo>
						</div>
					</MkFolder>
				</SearchMarker>

				<SearchMarker :keywords="['participants', 'limit', 'capacity', 'voice', 'call']">
					<MkFolder :defaultOpen="true">
						<template #icon><SearchIcon><i class="ti ti-users"></i></SearchIcon></template>
						<template #label><SearchLabel>{{ i18n.ts._voiceCall.capacityTitle }}</SearchLabel></template>
						<template #suffix>{{ capacityForm.savedState.voiceCallMaxParticipants }}</template>
						<template v-if="capacityForm.modified.value" #footer>
							<MkFormFooter :form="capacityForm"/>
						</template>

						<div class="_gaps">
							<SearchMarker :keywords="['participants', 'limit']">
								<MkInput v-model="capacityForm.state.voiceCallMaxParticipants" type="number" :min="1" :max="51" :step="1">
									<template #label><SearchLabel>{{ i18n.ts._voiceCall.capacityTitle }}</SearchLabel><span v-if="capacityForm.modifiedStates.voiceCallMaxParticipants" class="_modified">{{ i18n.ts.modified }}</span></template>
									<template #caption><SearchText>{{ i18n.ts._voiceCall.capacityDescription }}</SearchText></template>
								</MkInput>
							</SearchMarker>
						</div>
					</MkFolder>
				</SearchMarker>
			</div>
		</SearchMarker>
	</div>
</PageWithHeader>
</template>

<script lang="ts" setup>
import { computed, ref, watch } from 'vue';
import MkFolder from '@/components/MkFolder.vue';
import MkFormFooter from '@/components/MkFormFooter.vue';
import MkInfo from '@/components/MkInfo.vue';
import MkInput from '@/components/MkInput.vue';
import MkRadios from '@/components/MkRadios.vue';
import MkSwitch from '@/components/MkSwitch.vue';
import { useForm } from '@/composables/use-form.js';
import { i18n } from '@/i18n.js';
import { fetchInstance } from '@/instance.js';
import * as os from '@/os.js';
import { definePage } from '@/page.js';
import { misskeyApi } from '@/utility/misskey-api.js';

const meta = await misskeyApi('admin/meta');

const livekitSecretSet = ref(meta.voiceCallLivekitApiSecretSet);

const livekitSourceOptions = computed(() => [
	{ value: 'yaml' as const, label: i18n.ts._voiceCall.livekitSourceYaml },
	{ value: 'custom' as const, label: i18n.ts._voiceCall.livekitSourceCustom },
	{ value: 'disabled' as const, label: i18n.ts._voiceCall.livekitSourceDisabled },
]);

const livekitForm = useForm({
	voiceCallLivekitSource: meta.voiceCallLivekitSource,
	voiceCallLivekitUrl: meta.voiceCallLivekitUrl ?? '',
	voiceCallLivekitApiKey: meta.voiceCallLivekitApiKey ?? '',
	voiceCallLivekitApiSecret: '',
	clearSecret: false,
}, async (state) => {
	const secret = state.voiceCallLivekitApiSecret.trim();
	const shouldClearSecret = state.clearSecret && state.voiceCallLivekitSource !== 'custom';
	await os.apiWithDialog('admin/update-meta', {
		voiceCallLivekitSource: state.voiceCallLivekitSource,
		voiceCallLivekitUrl: state.voiceCallLivekitUrl,
		voiceCallLivekitApiKey: state.voiceCallLivekitApiKey,
		...(shouldClearSecret
			? { voiceCallLivekitApiSecret: null }
			: secret !== ''
				? { voiceCallLivekitApiSecret: secret }
				: {}),
	});
	if (shouldClearSecret) {
		livekitSecretSet.value = false;
	} else if (secret !== '') {
		livekitSecretSet.value = true;
	}
	livekitForm.state.voiceCallLivekitApiSecret = '';
	livekitForm.state.clearSecret = false;
	fetchInstance(true);
});

watch(() => livekitForm.state.voiceCallLivekitSource, (source) => {
	if (source === 'custom') {
		livekitForm.state.clearSecret = false;
	}
});

const capacityForm = useForm({
	voiceCallMaxParticipants: meta.voiceCallMaxParticipants,
}, async (state) => {
	await os.apiWithDialog('admin/update-meta', {
		voiceCallMaxParticipants: Number(state.voiceCallMaxParticipants),
	});
	fetchInstance(true);
});

const headerActions = computed(() => []);

const headerTabs = computed(() => []);

definePage(() => ({
	title: i18n.ts._voiceCall.settings,
	icon: 'ti ti-phone',
}));
</script>
