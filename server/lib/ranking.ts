/**
 * How the wall and Explore decide what to show first. It is a scoring formula
 * over what a person made, saved, voted for and gave 4 or 5 stars, computed in
 * our own database. No outside AI service sees any of it.
 *
 * The SQL below expects films as `f`. `me` is a query parameter ($n) holding the
 * id of the person looking, never user text.
 */

/** Saves by others, votes and good ratings, on a 0..1 scale (50 is full). */
export const POPULARITY_SQL = `LEAST(1.0, ln(1 +
    (SELECT COUNT(*) FROM saved_films ps WHERE ps.film_id = f.id AND ps.user_id <> f.uploader_id)
  + (SELECT COUNT(*) FROM votes pv WHERE pv.film_id = f.id)
  + (SELECT COUNT(*) FROM ratings pr WHERE pr.film_id = f.id AND pr.rating >= 4)
) / ln(51))`

/** What this person likes: genres and looks with a weight each. Goes before the SELECT. */
export const TASTE_CTE = (me: string) => `WITH liked AS (
    SELECT film_id FROM saved_films WHERE user_id = ${me}::uuid
    UNION ALL SELECT film_id FROM votes WHERE user_id = ${me}::uuid
    UNION ALL SELECT film_id FROM ratings WHERE user_id = ${me}::uuid AND rating >= 4
  ),
  taste AS (
    SELECT lower(tag) AS tag, SUM(weight)::float AS weight FROM (
      -- The films they made say the most.
      SELECT unnest(own.genre || own.look_tags) AS tag, 3 AS weight FROM films own WHERE own.uploader_id = ${me}::uuid
      UNION ALL
      SELECT unnest(x.genre || x.look_tags), 2 FROM liked JOIN films x ON x.id = liked.film_id
      UNION ALL
      SELECT unnest(mine.favorite_genres || ARRAY[mine.top_genre]), 2 FROM profiles mine WHERE mine.id = ${me}::uuid
    ) t
    WHERE tag IS NOT NULL AND tag <> ''
    GROUP BY 1
  ),
  liked_makers AS (SELECT DISTINCT x.uploader_id FROM liked JOIN films x ON x.id = liked.film_id)
`

/**
 * 0..1 for how much of their taste a film covers, plus a little for a filmmaker
 * they already like. Their own films get nothing, so the wall isn't all theirs.
 * Needs TASTE_CTE.
 */
export const tasteSql = (me: string) => `(CASE WHEN f.uploader_id = ${me}::uuid THEN 0 ELSE
    COALESCE((SELECT SUM(t.weight) FROM taste t WHERE t.tag IN (SELECT lower(g) FROM unnest(f.genre || f.look_tags) g))
             / NULLIF((SELECT SUM(weight) FROM taste), 0), 0)
    + CASE WHEN f.uploader_id IN (SELECT uploader_id FROM liked_makers) THEN 0.25 ELSE 0 END
  END)`
