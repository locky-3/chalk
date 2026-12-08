import type { Lesson, StudentActivity, StudentEvent } from "@chalk/schema";

/** In-memory lesson store (Phase 2 may persist to disk). */
export class LessonStore {
  private readonly lessons = new Map<string, Lesson>();
  private currentId: string | undefined;

  put(lesson: Lesson): void {
    this.lessons.set(lesson.id, lesson);
    this.currentId = lesson.id;
  }
  /** Store under a private key without making it current (headless previews). Returns the key. */
  putPreview(lesson: Lesson): string {
    const key = `preview-${lesson.id}`;
    this.lessons.set(key, lesson);
    return key;
  }
  get(id: string): Lesson | undefined {
    return this.lessons.get(id);
  }
  current(): Lesson | undefined {
    return this.currentId ? this.lessons.get(this.currentId) : undefined;
  }
  ids(): string[] {
    return [...this.lessons.keys()].filter((k) => !k.startsWith("preview-"));
  }
}

/** Append-only student event log per lesson. */
export class EventStore {
  private readonly events = new Map<string, StudentEvent[]>();

  add(event: StudentEvent): void {
    const list = this.events.get(event.lessonId) ?? [];
    list.push(event);
    this.events.set(event.lessonId, list);
  }

  list(lessonId: string): StudentEvent[] {
    return this.events.get(lessonId) ?? [];
  }

  summarize(lessonId: string, lesson?: Lesson): StudentActivity {
    const events = this.list(lessonId);
    const activity: StudentActivity = {
      lessonId,
      opened: false,
      stepsViewed: [],
      paramChanges: {},
      answers: [],
      sectionsViewed: [],
      errors: [],
      events,
    };
    for (const e of events) {
      switch (e.type) {
        case "lesson_opened":
          activity.opened = true;
          activity.locale = e.locale;
          break;
        case "locale_change":
          activity.locale = e.locale;
          break;
        case "prediction": {
          const p: NonNullable<StudentActivity["prediction"]> = {};
          if (e.option !== undefined) p.option = e.option;
          if (e.text !== undefined) p.text = e.text;
          const correct = lesson?.prediction?.correctOption;
          if (correct !== undefined && e.option !== undefined) p.correct = e.option === correct;
          activity.prediction = p;
          break;
        }
        case "step_view":
          if (!activity.stepsViewed.includes(e.index)) activity.stepsViewed.push(e.index);
          break;
        case "section_view":
          if (!activity.sectionsViewed.includes(e.section)) activity.sectionsViewed.push(e.section);
          break;
        case "param_change": {
          const pc = activity.paramChanges[e.param] ?? { count: 0, last: e.value };
          activity.paramChanges[e.param] = { count: pc.count + 1, last: e.value };
          break;
        }
        case "check_answer": {
          const a: StudentActivity["answers"][number] = { answer: e.answer, at: e.at };
          if (e.correct !== undefined) a.correct = e.correct;
          activity.answers.push(a);
          break;
        }
        case "error":
          activity.errors.push(e.message);
          break;
        default:
          break;
      }
    }
    return activity;
  }
}
