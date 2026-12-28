/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

export class ClipList1798443212296 {
	name = 'ClipList1798443212296';

	async up(queryRunner) {
		await queryRunner.query(`CREATE TABLE "clip_list" ("id" character varying(32) NOT NULL, "userId" character varying(32) NOT NULL, "name" character varying(128) NOT NULL, "isPublic" boolean NOT NULL DEFAULT false, "description" character varying(2048), "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_clip_list" PRIMARY KEY ("id"))`);
		await queryRunner.query(`COMMENT ON COLUMN "clip_list"."userId" IS 'The owner ID.'`);
		await queryRunner.query(`COMMENT ON COLUMN "clip_list"."name" IS 'The name of the Clip list.'`);
		await queryRunner.query(`COMMENT ON COLUMN "clip_list"."description" IS 'The description of the Clip list.'`);
		await queryRunner.query(`CREATE INDEX "IDX_b229e1c9bc74f1edf0363df71d" ON "clip_list" ("userId")`);
		await queryRunner.query(`ALTER TABLE "clip_list" ADD CONSTRAINT "FK_b229e1c9bc74f1edf0363df71d5" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
		await queryRunner.query(`CREATE TABLE "clip_list_item" ("id" character varying(32) NOT NULL, "listId" character varying(32) NOT NULL, "clipId" character varying(32) NOT NULL, "position" integer NOT NULL DEFAULT 0, CONSTRAINT "PK_clip_list_item" PRIMARY KEY ("id"))`);
		await queryRunner.query(`COMMENT ON COLUMN "clip_list_item"."listId" IS 'The list ID.'`);
		await queryRunner.query(`COMMENT ON COLUMN "clip_list_item"."clipId" IS 'The clip ID.'`);
		await queryRunner.query(`CREATE UNIQUE INDEX "IDX_fd28a49ab39f53e76b0b924a17" ON "clip_list_item" ("listId", "clipId")`);
		await queryRunner.query(`CREATE INDEX "IDX_2ffb860a27812320750c52624d" ON "clip_list_item" ("listId")`);
		await queryRunner.query(`CREATE INDEX "IDX_dc76e8b67bde4c81accd518b6d" ON "clip_list_item" ("clipId")`);
		await queryRunner.query(`ALTER TABLE "clip_list_item" ADD CONSTRAINT "FK_2ffb860a27812320750c52624de" FOREIGN KEY ("listId") REFERENCES "clip_list"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
		await queryRunner.query(`ALTER TABLE "clip_list_item" ADD CONSTRAINT "FK_dc76e8b67bde4c81accd518b6d8" FOREIGN KEY ("clipId") REFERENCES "clip"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
	}

	async down(queryRunner) {
		await queryRunner.query(`ALTER TABLE "clip_list_item" DROP CONSTRAINT "FK_dc76e8b67bde4c81accd518b6d8"`);
		await queryRunner.query(`ALTER TABLE "clip_list_item" DROP CONSTRAINT "FK_2ffb860a27812320750c52624de"`);
		await queryRunner.query(`DROP INDEX "public"."IDX_dc76e8b67bde4c81accd518b6d"`);
		await queryRunner.query(`DROP INDEX "public"."IDX_2ffb860a27812320750c52624d"`);
		await queryRunner.query(`DROP INDEX "public"."IDX_fd28a49ab39f53e76b0b924a17"`);
		await queryRunner.query(`DROP TABLE "clip_list_item"`);
		await queryRunner.query(`ALTER TABLE "clip_list" DROP CONSTRAINT "FK_b229e1c9bc74f1edf0363df71d5"`);
		await queryRunner.query(`DROP INDEX "public"."IDX_b229e1c9bc74f1edf0363df71d"`);
		await queryRunner.query(`DROP TABLE "clip_list"`);
	}
}
