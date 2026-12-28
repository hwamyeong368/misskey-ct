/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { Injectable } from '@nestjs/common';
import { Endpoint } from '@/server/api/endpoint-base.js';
import { ClipListService } from '@/core/ClipListService.js';
import { ApiError } from '../../error.js';
import { ClipListEntityService } from '@/core/entities/ClipListEntityService.js';

export const meta = {
	tags: ['clip-lists'],
	requireCredential: true,
	kind: 'read:account',
	res: { type: 'array', optional: false, nullable: false, items: { type: 'object', properties: { id: { type: 'string' }, userId: { type: 'string' }, name: { type: 'string' }, description: { type: 'string', nullable: true }, isPublic: { type: 'boolean' }, createdAt: { type: 'string' } } } },

} as const;

export const paramDef = {
	type: 'object',
	properties: {
		limit: { type: 'integer', minimum: 1, maximum: 100, default: 20 },
		untilId: { type: 'string', format: 'misskey:id' },
	},
	required: [],
} as const;

@Injectable()
export default class extends Endpoint<typeof meta, typeof paramDef> { // eslint-disable-line import/no-default-export
	constructor(
		private clipListService: ClipListService,
		private clipListEntityService: ClipListEntityService,
	) {
		super(meta, paramDef, async (ps, me) => {
			const lists = await this.clipListService.list(me, ps.limit, ps.untilId);
			return lists.map(list => this.clipListEntityService.packSummary(list));
		});
	}
}
