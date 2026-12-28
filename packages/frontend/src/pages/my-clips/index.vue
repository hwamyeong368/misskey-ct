<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<PageWithHeader v-model:tab="tab" :actions="headerActions" :tabs="headerTabs" :swipable="true">
	<div class="_spacer _gaps" style="--MI_SPACER-w: 700px;">
		<MkTip k="clips">
			{{ i18n.ts._clip.tip }}
		</MkTip>
		<div v-if="tab === 'my'" class="_gaps">
			<MkButton primary rounded class="add" @click="create"><i class="ti ti-plus"></i> {{ i18n.ts.add }}</MkButton>

			<MkPagination v-slot="{ items }" :paginator="paginator" class="_gaps" withControl>
				<MkClipPreview v-for="item in items" :key="item.id" :clip="item" :noUserInfo="true"/>
			</MkPagination>
		</div>
		<div v-else-if="tab === 'favorites'">
			<MkPagination v-slot="{ items }" :paginator="favoritesPaginator" class="_gaps" withControl>
				<MkClipPreview v-for="item in items" :key="item.id" :clip="item" :noUserInfo="true"/>
			</MkPagination>
		</div>
		<div v-else-if="tab === 'lists'" class="_gaps">
			<MkButton primary rounded class="add" @click="createList"><i class="ti ti-plus"></i> {{ i18n.ts._clipList.createNew }}</MkButton>

			<MkPagination v-slot="{ items }" :paginator="listsPaginator" class="_gaps" withControl>
				<MkA v-for="item in items" :key="item.id" :to="`/clip-lists/${item.id}`" :class="$style.listLink">
					<div :class="$style.listCard" class="_panel _gaps_s">
						<div :class="$style.listHeader">
							<b :class="$style.listName">{{ item.name }}</b>
							<span :class="$style.visibility">
								<i :class="item.isPublic ? 'ti ti-world' : 'ti ti-lock'"></i>
								{{ item.isPublic ? i18n.ts.public : i18n.ts.private }}
							</span>
						</div>
						<div v-if="item.description" :class="$style.listDescription">
							<Mfm :text="item.description" :plain="true" :nowrap="true"/>
						</div>
						<div v-if="getClipCount(item) != null" :class="$style.listMeta">
							{{ i18n.tsx._clipList.clipsCount({ n: number(getClipCount(item)!) }) }}
						</div>
					</div>
				</MkA>
			</MkPagination>
		</div>
	</div>
</PageWithHeader>
</template>

<script lang="ts" setup>
import { watch, ref, computed, markRaw, onActivated } from 'vue';
import * as Misskey from 'misskey-js';
import type { IPaginator } from '@/utility/paginator.js';
import MkPagination from '@/components/MkPagination.vue';
import MkButton from '@/components/MkButton.vue';
import MkClipPreview from '@/components/MkClipPreview.vue';
import * as os from '@/os.js';
import { i18n } from '@/i18n.js';
import { definePage } from '@/page.js';
import { clipsCache } from '@/cache.js';
import { Paginator } from '@/utility/paginator.js';
import { misskeyApi } from '@/utility/misskey-api.js';
import number from '@/filters/number.js';

type ClipListSummary = {
	id: string;
	userId: string;
	name: string;
	description: string | null;
	isPublic: boolean;
	createdAt: string;
	clipsCount?: number;
	items?: Misskey.entities.Clip[];
};

const tab = ref('my');

const paginator = markRaw(new Paginator('clips/list', {
}));

const favoritesPaginator = markRaw(new Paginator('clips/my-favorites', {
	// ページネーションに対応していない
	noPaging: true,
}));

const listsPaginator = markRaw(new Paginator('clip-lists/list' as any, {
	canFetchDetection: 'limit',
}) as unknown as IPaginator<ClipListSummary>);

const clipCounts = ref<Record<string, number>>({});
const loadingClipCountIds = new Set<string>();

function getClipCount(item: ClipListSummary): number | null {
	if (item.clipsCount != null) return item.clipsCount;
	if (item.items != null) return item.items.length;
	return clipCounts.value[item.id] ?? null;
}

watch(() => listsPaginator.items.value.map(item => item.id), () => {
	for (const item of listsPaginator.items.value) {
		if (item.clipsCount != null) {
			clipCounts.value[item.id] = item.clipsCount;
			continue;
		}
		if (item.items != null) {
			clipCounts.value[item.id] = item.items.length;
			continue;
		}
		if (clipCounts.value[item.id] !== undefined || loadingClipCountIds.has(item.id)) continue;

		loadingClipCountIds.add(item.id);
		(misskeyApi as any)('clip-lists/show', {
			listId: item.id,
		}).then((detail: { items?: Misskey.entities.Clip[] }) => {
			if (detail?.items) {
				clipCounts.value[item.id] = detail.items.length;
			}
		}).catch(() => {
			// Ignore clip count fetch errors on summary cards
		}).finally(() => {
			loadingClipCountIds.delete(item.id);
		});
	}
}, { immediate: true });

let activatedOnce = false;
onActivated(() => {
	if (!activatedOnce) {
		activatedOnce = true;
		return;
	}
	if (tab.value === 'lists') {
		clipCounts.value = {};
		listsPaginator.reload();
	}
});

async function create() {
	const { canceled, result } = await os.form(i18n.ts.createNewClip, {
		name: {
			type: 'string',
			label: i18n.ts.name,
		},
		description: {
			type: 'string',
			required: false,
			multiline: true,
			treatAsMfm: true,
			label: i18n.ts.description,
		},
		isPublic: {
			type: 'boolean',
			label: i18n.ts.public,
			default: false,
		},
	});

	if (canceled) return;

	os.apiWithDialog('clips/create', result);

	clipsCache.delete();

	paginator.reload();
}

async function createList() {
	const { canceled, result } = await os.form(i18n.ts._clipList.createNew, {
		name: {
			type: 'string',
			label: i18n.ts.name,
		},
		description: {
			type: 'string',
			required: false,
			multiline: true,
			treatAsMfm: true,
			label: i18n.ts.description,
		},
		isPublic: {
			type: 'boolean',
			label: i18n.ts.public,
			default: false,
		},
	});

	if (canceled) return;

	try {
		await (os.apiWithDialog as any)('clip-lists/create', {
			name: result.name,
			description: result.description || null,
			isPublic: result.isPublic,
		});
	} catch {
		return;
	}

	clipCounts.value = {};
	listsPaginator.reload();
}

const headerActions = computed(() => []);

const headerTabs = computed(() => [{
	key: 'my',
	title: i18n.ts.myClips,
	icon: 'ti ti-paperclip',
}, {
	key: 'favorites',
	title: i18n.ts.favorites,
	icon: 'ti ti-heart',
}, {
	key: 'lists',
	title: i18n.ts._clipList.tab,
	icon: 'ti ti-list',
}]);

definePage(() => ({
	title: i18n.ts.clip,
	icon: 'ti ti-paperclip',
}));
</script>

<style lang="scss" module>
.listLink {
	display: block;

	&:focus-visible {
		outline: none;

		.listCard {
			box-shadow: inset 0 0 0 2px var(--MI_THEME-focus);
		}
	}

	&:hover {
		text-decoration: none;
		color: var(--MI_THEME-accent);
	}
}

.listCard {
	padding: 16px;
}

.listHeader {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 8px;
}

.listName {
	min-width: 0;
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.visibility {
	display: inline-flex;
	align-items: center;
	gap: 4px;
	flex-shrink: 0;
	font-size: 85%;
	opacity: 0.7;
}

.listDescription {
	font-size: 90%;
}

.listMeta {
	font-size: 85%;
	opacity: 0.7;
}
</style>
