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
	requireCredential: false,
	kind: 'read:account',
	res: {
		type: 'object',
		optional: false, nullable: false,
		properties: {
			id: { type: 'string' },
			userId: { type: 'string' },
			name: { type: 'string' },
			description: { type: 'string', nullable: true },
			isPublic: { type: 'boolean' },
			createdAt: { type: 'string' },
			items: { type: 'array', items: { type: 'object', ref: 'Clip' } },
		},
	},

} as const;

export const paramDef = {
	type: 'object',
	properties: {
		listId: { type: 'string', format: 'misskey:id' },
	},
	required: ['listId'],
} as const;

@Injectable()
export default class extends Endpoint<typeof meta, typeof paramDef> { // eslint-disable-line import/no-default-export
	constructor(
		private clipListService: ClipListService,
		private clipListEntityService: ClipListEntityService,
	) {
		super(meta, paramDef, async (ps, me) => {
			const list = await this.clipListService.show(ps.listId, me);
			return await this.clipListEntityService.pack(list, me);
		});
	}
}
