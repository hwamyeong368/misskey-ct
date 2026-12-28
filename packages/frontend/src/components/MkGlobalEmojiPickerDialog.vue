<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<MkModal ref="modal" :preferType="'dialog'" :zPriority="'high'" @click="closeDialog" @esc="closeDialog" @closed="emit('closed')">
	<div class="_panel _gaps" :class="$style.root">
		<div :class="$style.header">
			<div :class="$style.titleWrap">
				<i class="ti ti-world" :class="$style.titleIcon"></i>
				<div :class="$style.title">{{ i18n.ts._globalEmojiPicker.title }}</div>
			</div>
			<button
				class="_button"
				:class="$style.closeButton"
				type="button"
				:aria-label="i18n.ts.close"
				@click="closeDialog"
			>
				<i class="ti ti-x"></i>
			</button>
		</div>

		<div class="_gaps_s">
			<MkInput
				v-model="inputText"
				autofocus
				:placeholder="i18n.ts._globalEmojiPicker.placeholder"
				:spellcheck="false"
				autocapitalize="off"
				@keydown="onInputKeydown"
			>
				<template #prefix><i class="ti ti-link"></i></template>
				<template #caption>{{ i18n.ts._globalEmojiPicker.hint }}</template>
			</MkInput>

			<div v-if="parsed != null" :class="$style.preview">
				<MkCustomEmoji
					:key="formattedCode ?? ''"
					:class="$style.previewEmoji"
					:name="parsed.name"
					:host="parsed.host"
				/>
				<span class="_monospace" :class="$style.previewCode">{{ formattedCode }}</span>
			</div>
			<div v-else-if="hasInput" :class="$style.error">
				<i class="ti ti-alert-circle"></i>
				<span>{{ i18n.ts._globalEmojiPicker.invalid }}</span>
			</div>
		</div>

		<div :class="$style.buttons">
			<MkButton inline rounded @click="closeDialog">{{ i18n.ts.cancel }}</MkButton>
			<MkButton inline primary rounded :disabled="parsed == null" @click="submit">{{ i18n.ts._globalEmojiPicker.insert }}</MkButton>
		</div>

		<div :class="$style.recentSection">
			<div :class="$style.recentHeader">
				<i class="ti ti-clock"></i>
				<span>{{ i18n.ts._globalEmojiPicker.recent }}</span>
			</div>
			<div v-if="recentEmojis.length > 0" :class="$style.recentList">
				<button
					v-for="item in recentEmojis"
					:key="formatGlobalEmojiCode(item)"
					class="_button"
					:class="$style.recentItem"
					type="button"
					:title="formatGlobalEmojiCode(item)"
					:aria-label="formatGlobalEmojiCode(item)"
					@click="selectEmoji(item)"
				>
					<MkCustomEmoji :name="item.name" :host="item.host" :normal="true"/>
					<span :class="$style.recentItemLabel">{{ formatGlobalEmojiCode(item) }}</span>
				</button>
			</div>
			<div v-else :class="$style.recentEmpty">
				{{ i18n.ts._globalEmojiPicker.recentEmpty }}
			</div>
		</div>
	</div>
</MkModal>
</template>

<script lang="ts" setup>
import { computed, ref, useTemplateRef } from 'vue';
import MkModal from '@/components/MkModal.vue';
import MkInput from '@/components/MkInput.vue';
import MkButton from '@/components/MkButton.vue';
import { i18n } from '@/i18n.js';
import {
	formatGlobalEmojiCode,
	loadRecentGlobalEmojis,
	parseGlobalEmoji,
	saveRecentGlobalEmoji,
} from '@/utility/global-emoji.js';
import type { GlobalEmoji } from '@/utility/global-emoji.js';

const emit = defineEmits<{
	(ev: 'done', code: string): void;
	(ev: 'closed'): void;
}>();

const modal = useTemplateRef('modal');
const inputText = ref('');
const recentEmojis = ref<GlobalEmoji[]>(loadRecentGlobalEmojis());

const parsed = computed(() => parseGlobalEmoji(inputText.value));
const hasInput = computed(() => inputText.value.trim() !== '');
const formattedCode = computed(() => parsed.value != null ? formatGlobalEmojiCode(parsed.value) : null);

function closeDialog() {
	modal.value?.close();
}

function selectEmoji(emoji: GlobalEmoji) {
	recentEmojis.value = saveRecentGlobalEmoji(emoji);
	emit('done', formatGlobalEmojiCode(emoji));
	modal.value?.close();
}

function submit() {
	if (parsed.value == null) return;
	selectEmoji(parsed.value);
}

function onInputKeydown(ev: KeyboardEvent) {
	if (ev.key === 'Enter' && parsed.value != null) {
		ev.preventDefault();
		ev.stopPropagation();
		submit();
	}
}
</script>

<style lang="scss" module>
.root {
	position: relative;
	margin: auto;
	padding: 24px;
	width: 100%;
	min-width: 300px;
	max-width: 440px;
	box-sizing: border-box;
	border-radius: 16px;
}

.header {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 8px;
}

.titleWrap {
	display: flex;
	align-items: center;
	gap: 8px;
	min-width: 0;
}

.titleIcon {
	font-size: 18px;
	color: var(--MI_THEME-accent);
}

.title {
	font-weight: bold;
	font-size: 1.05em;
}

.closeButton {
	display: flex;
	align-items: center;
	justify-content: center;
	width: 32px;
	height: 32px;
	border-radius: 8px;
	color: var(--MI_THEME-fg);
	opacity: 0.7;

	&:hover {
		opacity: 1;
		background: var(--MI_THEME-buttonHoverBg);
	}
}

.preview {
	display: flex;
	align-items: center;
	gap: 12px;
	padding: 10px 12px;
	border-radius: var(--MI-radius);
	background: var(--MI_THEME-buttonBg);
	min-height: 48px;
	box-sizing: border-box;
}

.previewEmoji {
	flex-shrink: 0;
	height: 32px;
}

.previewCode {
	min-width: 0;
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
	font-size: 0.9em;
	opacity: 0.85;
}

.error {
	display: flex;
	align-items: center;
	gap: 6px;
	font-size: 0.85em;
	color: var(--MI_THEME-error);
}

.buttons {
	display: flex;
	gap: 8px;
	flex-wrap: wrap;
	justify-content: flex-end;
}

.recentSection {
	padding-top: 12px;
	border-top: solid 0.5px var(--MI_THEME-divider);
}

.recentHeader {
	display: flex;
	align-items: center;
	gap: 6px;
	margin-bottom: 8px;
	font-size: 0.85em;
	opacity: 0.75;
}

.recentList {
	display: flex;
	flex-wrap: wrap;
	gap: 6px;
	max-height: 160px;
	overflow-y: auto;
}

.recentItem {
	display: inline-flex;
	align-items: center;
	gap: 6px;
	max-width: 100%;
	padding: 4px 8px;
	border-radius: 6px;
	background: var(--MI_THEME-buttonBg);
	font-size: 0.85em;
	transition: background 0.1s ease;

	&:hover {
		background: var(--MI_THEME-buttonHoverBg);
	}
}

.recentItemLabel {
	max-width: 160px;
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.recentEmpty {
	font-size: 0.85em;
	opacity: 0.65;
}
</style>
