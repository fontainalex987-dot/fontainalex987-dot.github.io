import { examId, lessonById, CHAPTERS } from '../../learn/curriculum';
import { c } from './kit';

/** Écran provisoire d'une leçon ou d'une épreuve (le lecteur complet arrive à l'étape 6 ter). */
export function LessonStub({ lessonId, examChapter, onClose }: { lessonId: string | null; examChapter: number | null; onClose: () => void }) {
  const found = lessonId ? lessonById(lessonId) : null;
  const chapter = examChapter ? CHAPTERS.find((ch) => ch.n === examChapter) : null;
  return (
    <div className="page">
      <section className={c('card glass stack')} style={{ maxWidth: 640, margin: '40px auto' }}>
        <span className={c('kick')}>{found ? `Chapitre ${found.chapter.roman} · Leçon ${found.lesson.id}` : `Chapitre ${chapter?.roman ?? ''} · ${examId(examChapter ?? 0)}`}</span>
        <h2 className={c('t cz')}>{found ? found.lesson.title : chapter?.exam.title}</h2>
        <p className={c('s')}>{found ? found.lesson.retain : 'Dix exercices mélangés, sans indice.'}</p>
        <button type="button" className={c('btn ghost')} onClick={onClose}>
          Retour
        </button>
      </section>
    </div>
  );
}
