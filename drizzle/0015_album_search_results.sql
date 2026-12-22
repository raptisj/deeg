CREATE TABLE "album_search_results" (
	"search_key" text PRIMARY KEY NOT NULL,
	"results" jsonb NOT NULL,
	"fetched_at" timestamp with time zone NOT NULL,
	CONSTRAINT "album_search_candidates" CHECK (jsonb_typeof("album_search_results"."results") = 'array' and jsonb_array_length("album_search_results"."results") <= 10)
);
