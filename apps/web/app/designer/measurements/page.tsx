/**
 * Designer Home — the MEASUREMENT LIBRARY, as the teacher drew it (27 November
 * 2026): the studio's four tabs, then every character of the production and
 * every actor and client as a size card, each opening its full sizing page
 * (components/MeasurementLibraryStudio.tsx, on 0142).
 *
 * Above it, how to take each measurement: the guide CostumeAI Studio
 * publishes from sir's CMS (our-content/MeasureGuide.tsx).
 */
import { DesignerFrame } from '../../../components/DesignerFrame';
import { MeasurementLibraryStudio } from '../../../components/MeasurementLibraryStudio';
import { MeasureGuide } from '../../../components/our-content/MeasureGuide';
import { W, WordsProvider } from '../../../components/site/Words';
import { readPageWords } from '../../../lib/site-words-server';

export const dynamic = 'force-dynamic';

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }): Promise<React.ReactElement> {
  const sp = await searchParams;
  const words = await readPageWords('measurements', sp['words'] === 'edit');
  return (
    <WordsProvider page="measurements" words={words.words} edit={words.mode === 'edit'} refused={words.mode === 'refused' ? words.reason : null} contents>
    <DesignerFrame active="measurements" title={<><W s="measurements.title">Measurement Library</W> <em><W s="measurements.title">· Sizes and fit</W></em></>} crumb="Every character in one place, with size guidance for the workroom">
      <MeasureGuide />
      <MeasurementLibraryStudio />
    </DesignerFrame>
    </WordsProvider>
  );
}
