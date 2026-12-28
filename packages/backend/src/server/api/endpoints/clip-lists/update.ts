/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { Injectable } from '@nestjs/common';
import { Endpoint } from '@/server/api/endpoint-base.js';
import { ClipListService } from '@/core/ClipListService.js';
import { ApiError } from '../../error.js';

export const meta = {
	tags: ['clip-lists'],
	requireCredential: true,
	kind: 'write:account',

} as const;

export const paramDef = {
	type: 'object',
	properties: {
		listId: { type: 'string', format: 'misskey:id' },
		name: { type: 'string', minLength: 1, maxLength: 100 },
		description: { type: 'string', nullable: true, maxLength: 2048 },
		isPublic: { type: 'boolean' },
	},
	required: ['listId'],
} as const;

@Injectable()
export default class extends Endpoint<typeof meta, typeof paramDef> { // eslint-disable-line import/no-default-export
	constructor(
		private clipListService: ClipListService,
	) {
		super(meta, paramDef, async (ps, me) => {
			await this.clipListService.update(me, ps.listId, ps.name, ps.description, ps.isPublic);
		});
	}
}
