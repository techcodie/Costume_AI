/**
 * Designer Home — MADE TO MEASURE, as the teacher drew it (26 November 2026):
 * the design's two tabs (this and Moodboards), then the Made to Measure Board
 * of the studio's personal clients, each taken through seven steps
 * (components/MadeToMeasureStudio.tsx, on 0141). The production's characters
 * and actors keep their measurements on the Measurement Library.
 *
 * Above it, how to take each measurement: the guide CostumeAI Studio
 * publishes from sir's CMS (our-content/MeasureGuide.tsx).
 */
import { DesignerFrame } from '../../../components/DesignerFrame';
import { MadeToMeasureStudio } from '../../../components/MadeToMeasureStudio';
import { MeasureGuide } from '../../../components/our-content/MeasureGuide';
import { W, WordsProvider } from '../../../components/site/Words';
import { readPageWords } from '../../../lib/site-words-server';

export const dynamic = 'force-dynamic';

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }): Promise<React.ReactElement> {
  const sp = await searchParams;
  const words = await readPageWords('made-to-measure', sp['words'] === 'edit');
  return (
    <WordsProvider page="made-to-measure" words={words.words} edit={words.mode === 'edit'} refused={words.mode === 'refused' ? words.reason : null} contents>
    <DesignerFrame active="made-to-measure" title={<><W s="made-to-measure.title">Made to</W> <em><W s="made-to-measure.title">Measure</W></em></>}>
      <MeasureGuide />
      <MadeToMeasureStudio />
    </DesignerFrame>
    </WordsProvider>
  );
}
