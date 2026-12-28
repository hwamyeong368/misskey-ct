<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<PageWithHeader :actions="headerActions">
	<div class="_spacer" style="--MI_SPACER-w: 800px;">
		<MkLoading v-if="fetching"/>

		<MkError v-else-if="error" @retry="loadClipList()"/>

		<div v-else-if="clipList" class="_gaps">
			<div class="_panel">
				<div class="_gaps_s" :class="$style.description">
					<div :class="$style.meta">
						<span :class="$style.metaItem">
							<i :class="clipList.isPublic ? 'ti ti-world' : 'ti ti-lock'"></i>
							{{ clipList.isPublic ? i18n.ts.public : i18n.ts.private }}
						</span>
						<span :class="$style.metaItem">
							<i class="ti ti-paperclip"></i>
							{{ i18n.tsx._clipList.clipsCount({ n: number(clipList.items.length) }) }}
						</span>
						<span :class="$style.metaItem">
							<i class="ti ti-clock"></i>
							<MkTime :time="clipList.createdAt" mode="detail"/>
						</span>
					</div>

					<div v-if="clipList.description">
						<Mfm :text="clipList.description" :isNote="false"/>
					</div>
					<div v-else :class="$style.noDescription">({{ i18n.ts.noDescription }})</div>

					<div v-if="isOwned || clipList.isPublic" class="_buttons">
						<MkButton v-if="isOwned" primary rounded @click="addClip">
							<i class="ti ti-plus"></i> {{ i18n.ts._clipList.addClip }}
						</MkButton>
						<MkButton v-if="clipList.isPublic" rounded @click="copyListUrl">
							<i class="ti ti-link"></i> {{ i18n.ts.copyUrl }}
						</MkButton>
					</div>
				</div>
			</div>

			<MkResult v-if="clipList.items.length === 0" type="empty" :text="i18n.ts._clipList.empty"/>

			<div v-else class="_gaps">
				<div v-for="(item, index) in clipList.items" :key="item.id" :class="$style.clipRow">
					<div :class="$style.clipPreview">
						<MkClipPreview :clip="item"/>
					</div>
					<div v-if="isOwned" :class="$style.clipControls">
						<MkButton
							v-tooltip="i18n.ts._clipList.moveUp"
							small
							iconOnly
							:disabled="index === 0 || reordering"
							:aria-label="i18n.ts._clipList.moveUp"
							@click="moveClip(index, -1)"
						>
							<i class="ti ti-arrow-up"></i>
						</MkButton>
						<MkButton
							v-tooltip="i18n.ts._clipList.moveDown"
							small
							iconOnly
							:disabled="index === clipList.items.length - 1 || reordering"
							:aria-label="i18n.ts._clipList.moveDown"
							@click="moveClip(index, 1)"
						>
							<i class="ti ti-arrow-down"></i>
						</MkButton>
						<MkButton
							v-tooltip="i18n.ts._clipList.removeClip"
							small
							iconOnly
							danger
							:disabled="reordering"
							:aria-label="i18n.ts._clipList.removeClip"
							@click="removeClip(item)"
						>
							<i class="ti ti-x"></i>
						</MkButton>
					</div>
				</div>
			</div>
		</div>
	</div>
</PageWithHeader>
</template>

<script lang="ts" setup>
import { computed, ref, watch } from 'vue';
import * as Misskey from 'misskey-js';
import { url } from '@@/js/config.js';
import type { MenuItem } from '@/types/menu.js';
import type { PageHeaderItem } from '@/types/page-header.js';
import MkButton from '@/components/MkButton.vue';
import MkClipPreview from '@/components/MkClipPreview.vue';
import { $i } from '@/i.js';
import { i18n } from '@/i18n.js';
import { mfmPlain } from '@/utility/mfm-plain.js';
import * as os from '@/os.js';
import { misskeyApi } from '@/utility/misskey-api.js';
import { definePage } from '@/page.js';
import { useRouter } from '@/router.js';
import { isSupportShare } from '@/utility/navigator.js';
import { copyToClipboard } from '@/utility/copy-to-clipboard.js';
import number from '@/filters/number.js';

type ClipListDetail = {
	id: string;
	userId: string;
	name: string;
	description: string | null;
	isPublic: boolean;
	createdAt: string;
	items: Misskey.entities.Clip[];
};

const props = defineProps<{
	listId: string;
}>();

const router = useRouter();

const clipList = ref<ClipListDetail | null>(null);
const fetching = ref(true);
const error = ref(false);
const reordering = ref(false);

const isOwned = computed<boolean>(() => $i != null && clipList.value != null && $i.id === clipList.value.userId);

async function loadClipList(silent = false) {
	const targetId = props.listId;
	if (!silent) {
		fetching.value = true;
		error.value = false;
	}

	try {
		const res = await (misskeyApi as any)('clip-lists/show', {
			listId: targetId,
		}) as ClipListDetail;
		if (props.listId !== targetId) return;
		clipList.value = res;
		error.value = false;
	} catch {
		if (props.listId !== targetId) return;
		if (!silent) {
			clipList.value = null;
			error.value = true;
		}
	} finally {
		if (props.listId === targetId && !silent) {
			fetching.value = false;
		}
	}
}

watch(() => props.listId, () => {
	loadClipList();
}, { immediate: true });

function getListUrl(): string {
	return `${url}/clip-lists/${clipList.value!.id}`;
}

function copyListUrl() {
	if (clipList.value == null) return;
	copyToClipboard(getListUrl());
}

function shareList(ev: PointerEvent) {
	if (clipList.value == null) return;

	if (!isSupportShare()) {
		copyListUrl();
		return;
	}

	const menuItems: MenuItem[] = [{
		icon: 'ti ti-link',
		text: i18n.ts.copyUrl,
		action: () => {
			copyListUrl();
		},
	}, {
		icon: 'ti ti-share',
		text: i18n.ts.share,
		action: async () => {
			if (clipList.value == null) return;
			navigator.share({
				title: clipList.value.name,
				text: clipList.value.description ?? '',
				url: getListUrl(),
			});
		},
	}];

	os.popupMenu(menuItems, ev.currentTarget ?? ev.target);
}

async function editList() {
	if (clipList.value == null) return;

	const { canceled, result } = await os.form(clipList.value.name, {
		name: {
			type: 'string',
			label: i18n.ts.name,
			default: clipList.value.name,
		},
		description: {
			type: 'string',
			required: false,
			multiline: true,
			treatAsMfm: true,
			label: i18n.ts.description,
			default: clipList.value.description,
		},
		isPublic: {
			type: 'boolean',
			label: i18n.ts.public,
			default: clipList.value.isPublic,
		},
	});

	if (canceled) return;

	const nextDescription = result.description || null;
	try {
		await (os.apiWithDialog as any)('clip-lists/update', {
			listId: clipList.value.id,
			name: result.name,
			description: nextDescription,
			isPublic: result.isPublic,
		});
	} catch {
		return;
	}

	clipList.value = {
		...clipList.value,
		name: result.name,
		description: nextDescription,
		isPublic: result.isPublic,
	};
}

async function deleteList() {
	if (clipList.value == null) return;

	const { canceled } = await os.confirm({
		type: 'warning',
		text: i18n.tsx.deleteAreYouSure({ x: mfmPlain(clipList.value.name) }),
	});
	if (canceled) return;

	try {
		await (os.apiWithDialog as any)('clip-lists/delete', {
			listId: clipList.value.id,
		});
	} catch {
		return;
	}

	router.push('/my/clips');
}

async function addClip() {
	if (clipList.value == null) return;

	let myClips: Misskey.entities.Clip[];
	try {
		myClips = await misskeyApi('clips/list', { limit: 100 });
	} catch {
		return;
	}

	const existingIds = new Set(clipList.value.items.map(item => item.id));
	const availableClips = myClips.filter(clip => !existingIds.has(clip.id));

	if (availableClips.length === 0) {
		await os.alert({
			type: 'info',
			text: i18n.ts._clipList.noClipsToAdd,
		});
		return;
	}

	const { canceled, result: chosenClipId } = await os.select({
		title: i18n.ts._clipList.addClip,
		items: availableClips.map(clip => ({
			value: clip.id,
			label: clip.name,
			caption: clip.description ?? undefined,
		})),
	});
	if (canceled || chosenClipId == null) return;

	try {
		await (os.apiWithDialog as any)('clip-lists/add-clip', {
			listId: clipList.value.id,
			clipId: chosenClipId,
		});
	} catch {
		return;
	}

	await loadClipList(true);
}

async function removeClip(clip: Misskey.entities.Clip) {
	if (clipList.value == null) return;

	const { canceled } = await os.confirm({
		type: 'warning',
		text: i18n.tsx._clipList.removeClipConfirm({ x: mfmPlain(clip.name) }),
	});
	if (canceled) return;

	try {
		await (os.apiWithDialog as any)('clip-lists/remove-clip', {
			listId: clipList.value.id,
			clipId: clip.id,
		});
	} catch {
		return;
	}

	clipList.value = {
		...clipList.value,
		items: clipList.value.items.filter(item => item.id !== clip.id),
	};
}

async function moveClip(index: number, direction: -1 | 1) {
	if (clipList.value == null || reordering.value) return;

	const targetIndex = index + direction;
	if (targetIndex < 0 || targetIndex >= clipList.value.items.length) return;

	const prevItems = clipList.value.items;
	const nextItems = [...prevItems];
	const moved = nextItems[index]!;
	nextItems[index] = nextItems[targetIndex]!;
	nextItems[targetIndex] = moved;

	clipList.value = {
		...clipList.value,
		items: nextItems,
	};
	reordering.value = true;

	try {
		await (os.apiWithDialog as any)('clip-lists/reorder', {
			listId: clipList.value.id,
			clipIds: nextItems.map(item => item.id),
		});
	} catch {
		if (clipList.value != null) {
			clipList.value = {
				...clipList.value,
				items: prevItems,
			};
		}
	} finally {
		reordering.value = false;
	}
}

const headerActions = computed<PageHeaderItem[] | null>(() => {
	if (clipList.value == null) return null;

	const actions: PageHeaderItem[] = [];

	if (isOwned.value) {
		actions.push({
			icon: 'ti ti-pencil',
			text: i18n.ts.edit,
			handler: editList,
		});
	}

	if (clipList.value.isPublic) {
		actions.push({
			icon: 'ti ti-share',
			text: i18n.ts.share,
			handler: shareList,
		});
	}

	if (isOwned.value) {
		actions.push({
			icon: 'ti ti-trash',
			text: i18n.ts.delete,
			danger: true,
			handler: deleteList,
		});
	}

	return actions.length > 0 ? actions : null;
});

definePage(() => ({
	title: clipList.value ? clipList.value.name : i18n.ts._clipList.title,
	icon: 'ti ti-list',
}));
</script>

<style lang="scss" module>
.description {
	padding: 16px;
}

.meta {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	gap: 12px;
	font-size: 90%;
	opacity: 0.7;
}

.metaItem {
	display: inline-flex;
	align-items: center;
	gap: 4px;
}

.noDescription {
	opacity: 0.7;
}

.clipRow {
	display: flex;
	align-items: flex-start;
	gap: 8px;
}

.clipPreview {
	flex: 1;
	min-width: 0;
}

.clipControls {
	display: flex;
	flex-direction: column;
	gap: 6px;
	flex-shrink: 0;
}
</style>
