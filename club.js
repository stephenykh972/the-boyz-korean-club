'use strict';

const ADMIN_BUILD = document.body.dataset.tb2Admin === 'true';
const LEGACY_COUNT = 15;
const STUDY_LEVELS = [...Array.from({length: LEVELS.length}, (_, i) => i).filter(i => i !== FAN_LEVEL)];
const LESSON_START = LEVELS.length;
const MODE_NAMES = {all:'全模式', vocab:'词汇', listening:'听音选中文', match:'听音选韩语', order:'句子排序'};
const LESSON_TOTAL = LEGACY_COUNT + window.TB3_COURSE.length;
const TEST_BLOCK = 15;
const stageNames = ['首尔大1A', '首尔大 1A', '首尔大1A'];
let activeStage = 0;
let loadError = '';
let utterance = null;
let playingId = 0;

for (const [offset, lesson] of window.TB3_COURSE.entries()) {
  const day = LEGACY_COUNT + offset + 1;
  LEVELS.push([`Day ${day} · ${lesson.title}`, lesson.units.map(unit=>unit==='字母'?'한글':`${unit}과`).join(' · ')]);
  STUDY_LEVELS.push(LESSON_START + offset);
}

function stopAudio() {
  playingId++;
  if (audio) {
    audio.pause();
    audio.removeAttribute('src');
    audio = null;
  }
  if (objectURL) {
    URL.revokeObjectURL(objectURL);
    objectURL = null;
  }
  if (utterance) {
    utterance = null;
    window.speechSynthesis?.cancel();
  }
}

function play(source, text = '', {status = toast, started = () => {}} = {}) {
  stopAudio();
  const id = playingId;
  function say() {
    if (id !== playingId) return;
    const koreanVoice = window.speechSynthesis?.getVoices().find(voice => /^ko(?:[-_]|$)/i.test(voice.lang));
    if (!text || !koreanVoice) {
      status(text ? '当前设备没有可用的韩语朗读声音。请启用系统韩语语音或使用已上传录音。' : '这个位置暂未配置可播放的录音。');
      return;
    }
    utterance = new SpeechSynthesisUtterance(text);
    utterance.voice = koreanVoice;
    utterance.lang = 'ko-KR';
    utterance.rate = 0.83;
    utterance.onstart = () => { if (id === playingId) started(); };
    utterance.onerror = () => { if (id === playingId) status('韩语朗读失败，请再次点击播放。'); };
    window.speechSynthesis.speak(utterance);
  }
  if (!source) {
    say();
    return;
  }
  objectURL = source instanceof Blob ? URL.createObjectURL(source) : null;
  const player = new Audio(objectURL || source);
  audio = player;
  const onFailure = () => {
    if (id !== playingId || audio !== player) return;
    player.pause();
    audio = null;
    if (objectURL) URL.revokeObjectURL(objectURL);
    objectURL = null;
    if (text) say();
    else status('录音无法播放。请检查文件格式或部署后的文件路径。');
  };
  player.addEventListener('ended', () => { if (id === playingId) stopAudio(); }, {once:true});
  player.addEventListener('error', onFailure, {once:true});
  player.play().then(() => { if (id === playingId && audio === player) started(); }).catch(onFailure);
}

function element(tag, className, text) {
  const result = document.createElement(tag);
  if (className) result.className = className;
  if (text !== undefined) result.textContent = text;
  return result;
}

function button(label, action, cls = 'btn ghost') {
  const result = element('button', cls, label);
  result.type = 'button';
  result.addEventListener('click', action);
  return result;
}

function asset(key) {
  return assets.find(item => item.key === key)?.blob || null;
}

function mergeRecords(defaults, local, identity) {
  return [...new Map([...defaults, ...local].map(row => [row[identity], row])).values()];
}

function migrateRewards() {
  if (progress.companionRewards) return;
  const name = MEMBERS[progress.selected][0];
  const dates = [...new Set(progress.dates)].sort();
  progress.companionRewards = {[name]:{count:Math.floor(longestStreak()/5), last:dates.at(-1), run:streak()%5}};
}

function unlockedEpisodes(name) {
  return progress.companionRewards?.[name]?.count || 0;
}

function recordStudyDay() {
  const name = MEMBERS[progress.selected][0];
  const day = dateKey();
  migrateRewards();
  if (progress.dates.includes(day)) return;
  progress.dates.push(day);
  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate()-1);
  const record = progress.companionRewards[name] ||= {count:0, run:0};
  record.run = record.last === dateKey(yesterday) ? record.run + 1 : 1;
  record.last = day;
  if (record.run === 5) {
    record.count++;
    record.run = 0;
  }
}

function extension(level) {
  return window.TB3_COURSE[level - LESSON_START];
}

function orderQuestion(id, level, chunks, answer) {
  const word = chunks.join(' ');
  return {id, level, mode:'order', word, chunks, answer, example:{korean:word,chinese:answer}};
}

function matchQuestion(source, wrong) {
  return {
    id:source.id + '-match', level:source.level, mode:'match', word:source.word,
    answer:source.word, translation:source.answer, wrong, sourceId:source.id
  };
}

function baseQuestions(level) {
  const lesson = extension(level);
  if (!lesson) {
    const words=(BANK[level] || []).map(([word, answer, wrong], i) => ({
      id:level === FAN_LEVEL ? `seed-fm-dec-${[0,4,5,7].includes(i) ? 'word-' : ''}${i}` : `seed-${level}-${i}`,
      word, answer, wrong, mode:'vocab', level
    }));
    const index=level===FAN_LEVEL?LEGACY_COUNT:lessonNumber(level)-1;
    const sentences=window.TB3_PRACTICE.orders[index].map(([chunks,answer],i)=>orderQuestion(`short-${level}-o${i}`,level,chunks,answer));
    return [...words,...sentences];
  }
  const words = lesson.words.map(row=>({
    ...row, level, mode:'vocab', example:row.examples[0],
    wrong:[...new Set(lesson.words.filter(other=>other.answer !== row.answer).map(other=>other.answer))].slice(0,3)
  }));
  return [...words,...lesson.sentences.map(row=>orderQuestion(row.id,level,row.chunks,row.answer))];
}

function splitLevel(oldLevel) {
  const offset=oldLevel-LESSON_START;
  return LESSON_START+Math.floor(offset/2)+(offset%2)*TEST_BLOCK;
}

function migrateQuestion(q) {
  if (q.curriculumRevision===3 || q.level<LESSON_START) return q;
  const index=window.TB3_COURSE.findIndex(lesson=>[...lesson.words,...lesson.sentences].some(row=>row.id===q.id));
  const level=index>=0 ? LESSON_START+index : q.curriculumRevision===2 ? q.level : splitLevel(q.level);
  return {...q,level,curriculumRevision:3};
}

function pool(level) {
  return mergeRecords(baseQuestions(level),custom.filter(q => q.level===level), 'id')
    .filter(q => !q.deleted && (!q.mode || q.mode==='vocab' || q.mode==='order'))
    .map(q => ({mode:'vocab', ...q}));
}

function wordsFor(level) {
  return pool(level).filter(q=>q.mode==='vocab');
}

function practiceQuestions(level, mode) {
  if (mode==='order') return pool(level).filter(q=>q.mode==='order');
  const available=wordsFor(level);
  const words=['listening','match'].includes(mode) ? available.filter(q=>!/[.!?。！？]/.test(q.word) &&
    !/(?:세요|십시오|습니다|습니까|이에요|예요|해요|가요|와요|워요|려요|워요)$/.test(q.word)) : available;
  if (mode==='listening') return words.map(q=>({...q,mode}));
  if (mode==='match') {
    const unique=[...new Set(words.map(q=>q.word))];
    return words.map(q=>matchQuestion(q,unique.filter(word=>word!==q.word).slice(0,3))).filter(q=>q.wrong.length===3);
  }
  return words;
}

function migrateCourseProgress(previous) {
  if (previous.curriculumRevision===3) return previous;
  if (previous.curriculumRevision===2) return {...previous,curriculumRevision:3};
  const passed=previous.passed.map(level=>level<LESSON_START ? level : splitLevel(level));
  const tests={};
  if (previous.tests?.[0]) tests[0]=previous.tests[0];
  if (previous.tests?.[1]?.passed && previous.tests?.[2]?.passed) {
    tests[1]=tests[2]={passed:true,score:Math.min(previous.tests[1].score,previous.tests[2].score),
      assisted:Math.max(previous.tests[1].assisted||0,previous.tests[2].assisted||0)};
  }
  return {...previous,passed,tests,curriculumRevision:3};
}

function lessonNumber(level) {
  return STUDY_LEVELS.indexOf(level) + 1;
}

function allPassed(block) {
  return STUDY_LEVELS.slice(block*TEST_BLOCK,(block+1)*TEST_BLOCK).every(level => progress.passed.includes(level));
}

function available(level) {
  if (level === FAN_LEVEL || progress.passed.includes(level) || ADMIN_BUILD) return true;
  const position = STUDY_LEVELS.indexOf(level);
  return position === 0 || (
    position > 0 && progress.passed.includes(STUDY_LEVELS[position - 1]) &&
    (position % TEST_BLOCK !== 0 || !!progress.tests?.[position/TEST_BLOCK-1]?.passed)
  );
}

function testQuestions(block) {
  const levels = STUDY_LEVELS.slice(block*TEST_BLOCK,(block+1)*TEST_BLOCK);
  return levels.flatMap((level, offset) => {
    const mode = ['vocab','match','order','listening'][offset%4];
    const choices = practiceQuestions(level,mode);
    return shuffle(choices.length ? choices : wordsFor(level)).slice(0,1);
  });
}

function renderDashboard() {
  if (loadError) return;
  const count = STUDY_LEVELS.filter(level => progress.passed.includes(level)).length;
  $('dashMember').textContent = MEMBERS[progress.selected][0];
  $('dashLevels').textContent = `${count} / ${LESSON_TOTAL}`;
  $('dashStreak').textContent = `${streak()} DAYS`;
  if ($('archiveSummary')) $('archiveSummary').textContent = `已通关 ${count} / ${LESSON_TOTAL} 关 · 累计答题 ${progress.attempts} 次。`;
  const marks = $('dayMarks');
  marks.replaceChildren();
  const name = MEMBERS[progress.selected][0];
  const record = progress.companionRewards?.[name];
  const previous = new Date();
  previous.setDate(previous.getDate()-1);
  const run = [dateKey(),dateKey(previous)].includes(record?.last) ? record.run : 0;
  for (let i=1; i<=5; i++) marks.append(element('div','day'+(i<=run?' done':''),`DAY ${i}`));
  $('streakDetail').textContent = `${name} · 本轮 ${run}/5 天 · 已解锁 ${unlockedEpisodes(name)} 篇。${progress.dates.includes(dateKey()) ? '今日已记录。' : '今日尚未达标。'}`;
  renderLevels();
  renderStory();
  renderReading();
}

function renderLevels() {
  const map = $('levelMap');
  map.replaceChildren();
  const stages = element('div','course-stages');
  stageNames.forEach((stage, i) => {
    const tab = button(`${i*15+1}–${(i+1)*15} · ${stage}`, () => {activeStage=i;renderLevels();});
    tab.setAttribute('aria-pressed',String(activeStage===i));
    stages.append(tab);
  });
  map.append(stages);
  const levels = STUDY_LEVELS.slice(activeStage*TEST_BLOCK,(activeStage+1)*TEST_BLOCK);
  for (const level of levels) {
    const passed = progress.passed.includes(level);
    const access = available(level);
    const name = LEVELS[level][0];
    const label = extension(level) ? name : `Day ${lessonNumber(level)} · ${name}`;
    const tile = button('', () => openLesson(level), 'level'+(passed?' passed':''));
    tile.disabled = !access;
    const copy = element('span');
    const displayName = {7:'NEW',8:'KEVIN',9:'ERIC'}[lessonNumber(level)] ?? MEMBERS[lessonTeacher(level)][0];
    copy.append(element('strong','',label),element('small','',`${LEVELS[level][1]} · ${displayName} · ${passed?'已通关':access?'开始学习':'待解锁'}`));
    tile.append(element('span','node',passed?'✓':String(lessonNumber(level))),copy);
    map.append(tile);
  }
  const result = progress.tests?.[activeStage];
  const block = activeStage;
  const test = button(`综合 TEST ${block+1}${result ? ` · 最佳 ${result.score}/15${result.assisted?' · 文本辅助':''}` : ''}`, () => {
    launchQuiz({block,items:testQuestions(block),title:`综合 TEST ${block+1}`});
  },'btn test-button');
  test.disabled = !allPassed(block) && !ADMIN_BUILD;
  map.append(test);
  if (block===0) map.append(button('★ Fan Meeting 特别支线',()=>openLesson(FAN_LEVEL)));
}

function unitPractice(unit) {
  const practice = window.TB3_PRACTICE.units[unit];
  const section = element('details','lesson-reference');
  section.append(element('summary','',`单元实践 · 教材 p. ${practice.pages}`));
  section.append(element('p','',practice.pronunciation));
  const reading = element('p','',practice.reading);
  reading.lang = 'ko';
  section.append(element('h4','','阅读与理解'),reading,element('p','',practice.question));
  section.append(button('♫ 听短文',()=>play(null,practice.reading)));
  const reference = element('details');
  const sample = element('p','',practice.sample);
  sample.lang = 'ko';
  reference.append(element('summary','','查看参考答案'),element('p','',practice.answer),sample);
  section.append(element('h4','','口语与书写'),element('p','',practice.speaking),element('p','',practice.writing),reference);
  return section;
}

function openLesson(level) {
  stopAudio();
  hideVoiceCaption();
  quiz = null;
  const root = $('quizBody');
  root.replaceChildren();
  const lesson = extension(level);
  const title = LEVELS[level][0];
  root.append(element('h3','',title));
  if (lesson) {
    root.append(element('p','lesson-note',lesson.note));
    const study = element('details','lesson-reference');
    study.append(element('summary','','词汇与例句'));
    const list = element('ul');
    for (const q of wordsFor(level)) {
      const item = element('li','',`${q.word} · ${q.answer}`);
      item.append(renderVocabularyExamples(q));
      list.append(item);
    }
    study.append(list);
    root.append(study);
    if (lesson.phrases.length) {
      const expressions=element('details','lesson-reference');
      expressions.append(element('summary','','教材常用表达 · 例句'));
      for (const [ko,zh] of lesson.phrases) expressions.append(element('p','',`${ko} · ${zh}`));
      root.append(expressions);
    }
    for (const unit of lesson.units) {
      if (!extension(level+1)?.units.includes(unit)) root.append(unitPractice(unit));
    }
  }
  const modes = element('div','mode-picker');
  for (const [mode,label] of Object.entries(MODE_NAMES)) {
    const selected=practiceQuestions(level,mode);
    if (!selected.length) continue;
    const action = button(mode==='all'?'正式闯关':`${label}练习`, () => {
      let questions=shuffle(selected);
      if (mode==='all') questions=shuffle([...questions.filter(q=>!q.supplement),...questions.filter(q=>q.supplement).slice(0,2)]).slice(0,lesson?6:8);
      else if (mode!=='order') questions=questions.slice(0,lesson?6:12);
      launchQuiz({level,mode,items:questions,title});
    }, mode==='all'?'btn':'btn ghost');
    modes.append(action);
  }
  root.append(modes);
  $('quizFeedback').textContent = '正式闯关答对至少 75% 可记录通关。单项练习可重复进行。';
  $('quizNext').disabled = true;
  $('quizBar').style.width = '0%';
  $('quizTitle').textContent = 'THE LANGUAGE TRIAL';
  openQuiz();
}

function openQuiz() {
  $('quizModal').classList.remove('hidden');
  document.body.style.overflow = 'hidden';
  $('closeQuiz').focus({preventScroll:true});
  $('quizBody').closest('.quiz-box').scrollTop = 0;
}

function closeQuiz() {
  quiz = null;
  stopAudio();
  $('quizModal').classList.add('hidden');
  document.body.style.overflow = '';
}

function launchQuiz(settings) {
  if (!settings.items.length) {
    toast('这个练习暂时没有可用题目。');
    return;
  }
  stopAudio();
  hideVoiceCaption();
  quiz = {...settings,index:0,correct:0,answered:false,done:false,finishing:false,assisted:0};
  openQuiz();
  renderQuestion();
}

function renderVocabularyExamples(q) {
  const output=document.createDocumentFragment();
  output.append(renderExample(q));
  const shown=new Set([exampleFor(q).korean]);
  for (const [i,example] of (q.examples || []).entries()) {
    if (shown.has(example.korean)) continue;
    shown.add(example.korean);
    output.append(renderExample({...q,id:`${q.id}-example-${i}`,example}));
  }
  return output;
}

function orderAudio(q) {
  const example = exampleFor(q);
  return (example.korean === q.word && example.blob) || asset(`question:${q.id}`) || q.audio;
}

function questionAudio(q) {
  const direct = asset(`question:${q.id}`) || q.audio;
  if (q.mode === 'match' && !direct && q.sourceId) {
    const source = pool(q.level).find(item=>item.id===q.sourceId);
    if (source?.word === q.word && source.mode!=='match') return questionAudio(source);
  }
  if (direct || !q.id.startsWith('course-')) return direct;
  for (let level=0;level<LESSON_START;level++) {
    for (const archived of pool(level)) {
      if (archived.mode==='vocab' && archived.word===q.word) {
        const clip=asset(`question:${archived.id}`) || archived.audio;
        if (clip) return clip;
      }

    }
  }
  return null;
}

function grade(q, right, answer) {
  if (!quiz || quiz.answered) return;
  quiz.answered = true;
  if (right) quiz.correct++;
  const answerText = q.mode==='order' ? q.chunks.join(' ') : q.mode==='match' ? q.translation : q.answer;
  const feedback = $('quizFeedback');
  feedback.classList.toggle('grade-correct',right);
  feedback.classList.toggle('grade-wrong',!right);
  feedback.textContent = right && q.mode!=='match' ? '答对了。' : `${right ? '答对了。' : '答错了。'}正确答案 · ${answerText}`;
  if (q.mode==='order') {
    const review = element('div','quiz-example');
    const sentence = element('p','',answerText);
    sentence.lang = 'ko';
    review.append(sentence,button('♫ 播放例句',()=>play(orderAudio(q),answerText,{status:toast})));
    $('quizBody').append(review);
  } else if (q.mode==='listening') {
    const review = element('p','quiz-example',q.word);
    review.lang = 'ko';
    $('quizBody').append(review);
  } else if (q.mode==='vocab' && quiz.block===undefined) $('quizBody').append(renderVocabularyExamples(q));
  $('quizBody').querySelectorAll('.answers button, .order-area button').forEach(node => {
    node.disabled=true;
    if (q.mode!=='order') {
      if (node.textContent===q.answer) node.classList.add('correct');
      else if (node.textContent===answer) node.classList.add('wrong');
    }
  });
  $('quizNext').disabled = false;
}

function renderOrdering(q,root) {
  const area = element('div','order-area');
  const choices = shuffle(q.chunks.map((word,id)=>({word,id})));
  if (choices.every((part,i)=>part.word===q.chunks[i])) choices.reverse();
  let selected = [];
  function draw() {
    area.replaceChildren();
    const line = element('div','order-line');
    line.setAttribute('aria-label','已排序的句子');
    if (!selected.length) line.append(element('span','muted','依次点击下方组块'));
    for (const part of selected) line.append(button(part.word, () => {
      selected = selected.filter(item => item.id !== part.id);
      draw();
    }));
    const options = element('div','order-options');
    for (const part of choices) {
      const pick = button(part.word, () => {selected.push(part);draw();});
      pick.disabled = selected.some(item=>item.id===part.id);
      options.append(pick);
    }
    const submit = button('提交句子', () => grade(q,selected.every((part,i)=>part.word===q.chunks[i])), 'btn');
    submit.disabled = selected.length !== q.chunks.length;
    area.append(line,options,submit);
  }
  draw();
  root.append(area);
}

function renderQuestion() {
  stopAudio();
  const q = quiz.items[quiz.index];
  const current = quiz;
  const count = quiz.items.length;
  $('quizBar').style.width = `${quiz.index/count*100}%`;
  $('quizNext').disabled = true;
  $('quizNext').textContent = quiz.index === count-1 ? '查看结果 →' : '下一题 →';
  $('quizFeedback').textContent = '';
  $('quizFeedback').classList.remove('grade-correct','grade-wrong');
  $('quizTitle').textContent = quiz.title;
  const root = $('quizBody');
  root.replaceChildren(element('div','eyebrow',`${quiz.index+1} / ${count} · ${MODE_NAMES[q.mode]}`));
  const isListening = q.mode==='listening' || q.mode==='match';
  root.append(element('h3','',q.mode==='match'?'听声音，选择听到的韩语':q.mode==='listening'?'听韩语，选中文意思':q.mode==='order'?q.answer:q.word));
  if (q.mode==='order') {
    renderOrdering(q, root);
    return;
  }
  const options = element('div','answers');
  const showChoices = () => {
    if (quiz!==current || quiz.items[quiz.index]!==q || quiz.answered) return;
    $('quizFeedback').textContent = '';
    options.querySelectorAll('button').forEach(choice=>choice.disabled=false);
  };
  const listen = button(isListening?'♫ 播放听力':'♫ 听发音', () => {
    play(questionAudio(q),q.word,{
      status:message=>{
        $('quizFeedback').textContent=message;
        if (quiz.block!==undefined) {
          $('quizFeedback').append(button('跳过听力题',()=>grade(q,false,'')));
        }
      },
      started:showChoices
    });
  });
  root.append(listen);
  if (isListening && (quiz.mode==='all' || quiz.block!==undefined)) {
    const transcript = button('使用文本辅助',()=>{
      if (quiz!==current || quiz.answered) return;
      stopAudio();
      const text = element('p','quiz-example',q.word);
      text.lang='ko';
      transcript.replaceWith(text);
      quiz.assisted++;
      showChoices();
      $('quizFeedback').textContent='这题计为文本辅助。';
    });
    root.append(transcript);
  }
  for (const choice of shuffle([q.answer,...q.wrong])) {
    const option = button(choice,()=>grade(q,choice===q.answer,choice),'');
    option.disabled = isListening;
    if (q.mode==='match') option.lang='ko';
    options.append(option);
  }
  root.append(options);
}

async function finishQuiz() {
  const result = quiz;
  result.finishing = true;
  $('quizNext').disabled = true;
  const {level,block,mode,correct,items} = result;
  const required = Math.ceil(items.length * .75);
  const passed = correct>=required;
  const before = structuredClone(progress);
  progress.attempts += items.length;
  if (block!==undefined) {
    progress.tests ||= {};
    if (!progress.tests[block] || correct>progress.tests[block].score || (correct===progress.tests[block].score && result.assisted<(progress.tests[block].assisted||0))) progress.tests[block]={score:correct,passed,assisted:result.assisted};
  } else if (mode==='all' && passed) {
    if (!progress.passed.includes(level)) progress.passed.push(level);
    if (level !== FAN_LEVEL) recordStudyDay();
  }
  try { await saveProgress(); }
  catch (error) {
    progress = before;
    result.finishing = false;
    toast('保存失败，请重试。'+error.message);
    if (quiz===result) $('quizNext').disabled = false;
    return;
  }
  if (passed && level!==FAN_LEVEL && mode==='all') window.TB2?.onLessonComplete(true);
  renderDashboard();
  if (quiz!==result) return;
  const voiceType = passed?'finish':'retry';
  const showResultVoice = mode==='all' || block!==undefined;
  if (showResultVoice) playVoice(voiceType);
  const root = $('quizBody');
  root.replaceChildren(element('h3','',passed?'练习完成':'再试一次'));
  root.append(element('p','muted',`得分 ${correct} / ${items.length} · ${required} 题达标`));
  if (showResultVoice && asset(`${progress.selected}:voice:${voiceType}`)) root.append(button('♫ 重听成员语音',()=>playVoice(voiceType)));
  if (result.assisted) root.append(element('p','muted',`其中 ${result.assisted} 题使用文本辅助。`));
  if (mode==='all' && passed && level!==FAN_LEVEL) root.append(element('p','','本关已通关，学习日已记录。'));
  if (block!==undefined && passed) root.append(element('p','', block<stageNames.length-1 ? '已解锁下一阶段。' : '已通过全部阶段的最终测试。'));
  $('quizFeedback').textContent = '';
  $('quizBar').style.width='100%';
  $('quizNext').textContent='返回会所 →';
  $('quizNext').disabled=false;
  result.done = true;
}

function installProgressTransfer() {
  const disclosure = element('details','progress-transfer');
  const input = element('input');
  const status = element('p','muted');
  input.type='file';
  input.accept='.json,application/json';
  input.setAttribute('aria-label','选择学习进度备份');
  const save = button('下载我的学习进度',()=>{
    const local=localStorage.getItem('tb2_surprise_v1');
    const data={format:'THE_BOYZ_3_PROGRESS', progress, privateState:local};
    const link=element('a');
    link.href=URL.createObjectURL(new Blob([JSON.stringify(data)],{type:'application/json'}));
    link.download='THE_BOYZ_PROGRESS.json';
    link.click();
    setTimeout(()=>URL.revokeObjectURL(link.href),3000);
  });
  const load = button('从备份恢复并刷新',async()=>{
    if (!input.files[0]) {
      status.textContent='请先选择备份 JSON。恢复会用备份进度替换当前进度。';
      return;
    }
    load.disabled=true;
    try {
      const data=JSON.parse(await input.files[0].text());
      const previous=data.progress || data.stores?.state?.find(x=>x.key==='progress')?.value;
      if (!previous || !Number.isInteger(previous.selected) || !MEMBERS[previous.selected] ||
        !Array.isArray(previous.passed) || !Array.isArray(previous.dates)) throw Error('找不到有效的会所学习进度。');
      const restored={curriculumRevision:previous.curriculumRevision,selected:previous.selected,passed:[...new Set(previous.passed.filter(x=>Number.isInteger(x)&&x>=0&&x<(previous.curriculumRevision===2?LEVELS.length:46)))],
        attempts:Math.max(0,Number(previous.attempts)||0),dates:[...new Set(previous.dates.filter(x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x)))]};
      if (data.format==='THE_BOYZ_3_PROGRESS') {
        if (previous.companionRewards) restored.companionRewards=previous.companionRewards;
        if (previous.tests) restored.tests=previous.tests;
      }
      const privateState=data.privateState || data.localStorage?.tb2_surprise_v1;
      if (privateState && typeof JSON.parse(privateState)!=='object') throw Error('私人互动记录无效。');
      await put('state',{key:'progress',value:migrateCourseProgress(restored)});
      if (privateState) localStorage.setItem('tb2_surprise_v1',privateState);
      location.reload();
    } catch(error) {
      status.textContent='恢复失败：'+error.message;
      load.disabled=false;
    }
  });
  disclosure.append(element('summary','','备份／恢复进度'), element('p','muted','恢复会替换当前浏览器的学习进度。支持会所旧版完整备份。'),save,input,load,status);
  $('streakDetail').after(disclosure);
}

async function initializeClub() {
  const menu = $('menu');
  menu.addEventListener('click',()=>{
    menu.setAttribute('aria-expanded',String($('nav').classList.toggle('open')));
  });
  $('nav').querySelectorAll('a').forEach(link=>link.addEventListener('click',()=>{
    $('nav').classList.remove('open');
    menu.setAttribute('aria-expanded','false');
  }));
  $('closeQuiz').addEventListener('click',closeQuiz);
  document.addEventListener('keydown',event=>{
    if (event.key==='Escape' && !$('quizModal').classList.contains('hidden')) closeQuiz();
  });
  $('quizNext').addEventListener('click',()=>{
    if (!quiz || quiz.finishing && !quiz.done) return;
    if (quiz.done) closeQuiz();
    else if (quiz.answered) {
      if (quiz.index===quiz.items.length-1) void finishQuiz();
      else {
        quiz.index++;
        quiz.answered=false;
        renderQuestion();
      }
    }
  });
  $('storyPlayAudio').addEventListener('click',playStoryScene);
  window.speechSynthesis?.getVoices();
  try {
    db = await openDB();
    const [saved,questions,files] = await Promise.all([getAll('state'),getAll('questions'),getAll('assets')]);
    progress = migrateCourseProgress({...progress,...saved.find(row=>row.key==='progress')?.value});
    assets = mergeRecords(window.TB3_CONTENT.assets,files,'key');
    custom = mergeRecords(window.TB3_CONTENT.questions,questions,'id').map(migrateQuestion);
    migrateRewards();
    const next = STUDY_LEVELS.findIndex(level=>!progress.passed.includes(level));
    activeStage = next<0 ? stageNames.length-1 : Math.floor(next/TEST_BLOCK);
    if (activeStage>0 && !progress.tests?.[activeStage-1]?.passed) activeStage--;
    renderMembers();
    renderDashboard();
    window.TB2?.onMemberChange();
    installProgressTransfer();
    if (ADMIN_BUILD) setupStudio();
  } catch (error) {
    loadError = error.message;
    $('levelMap').textContent = '会所无法载入。请在允许本地存储的浏览器中打开。'+error.message;
    toast(loadError);
  }
}

document.addEventListener('DOMContentLoaded', initializeClub, {once:true});

const READING_UNLOCK = 15;
const READING_NAMES = ['孙英宰','裴俊英','金泳勋','李贤在','李柱延','文炯书','崔澯熙','池昌民','金善旴'];

function readingEntries(member) {
  const prefix=`reading:${member}:`;
  const defaults=window.TB3_LETTERS[member] || [];
  const saved=assets.filter(row=>row.key.startsWith(prefix)).map(row=>({
    ...(defaults.find(item=>item.key===row.key) || {}), ...row
  }));
  return mergeRecords(defaults,saved,'key');
}

function installReading() {
  const mission=$('tb2MissionDone');
  if (!mission) return;
  const panel=element('section','reading-room');
  panel.id='readingRoom';
  panel.append(element('h3','','Letters'),element('div','reading-content'));
  const layout=mission.closest('.tb2-layout');
  (layout || mission).after(panel);
  renderReading();
}

function renderReading() {
  const panel=$('readingRoom');
  if (!panel) return;
  const content=panel.querySelector('.reading-content');
  const count=STUDY_LEVELS.filter(level=>progress.passed.includes(level)).length;
  content.replaceChildren();
  if (count<READING_UNLOCK) {
    content.append(element('p','muted',`通关 ${READING_UNLOCK} 个正式关卡后解锁 · ${count}/${READING_UNLOCK}`));
    return;
  }
  const [member]=MEMBERS[progress.selected];
  const entries=readingEntries(member);
  for (const chapter of [1,2]) {
    const group=element('section','letter-group');
    group.append(element('h4','letter-stage',chapter===1?'DAY 1–15':'DAY 16–30'));
    if (chapter===2 && count<READING_UNLOCK*2) {
      group.append(element('p','muted',`通关 30 关后开启第二封信 · ${count}/30`));
    } else {
      for (const entry of entries.filter(row=>(row.chapter||1)===chapter)) {
        const details=element('details','reading-entry');
        details.append(element('summary','letter-envelope',`✉  ${entry.title}`));
        const letter=element('article','reading-letter');
        const header=element('header','letter-header');
        const avatar=element('div','letter-avatar');
        photoInto(avatar,progress.selected);
        header.append(avatar,element('p','letter-sender',`${member} · ${READING_NAMES[progress.selected]}`),
          element('h4','letter-title',entry.title));
        const status=element('p','letter-status');
        status.setAttribute('role','status');
        const listen=button('♫ Listen',()=>play(entry.blob,entry.korean,{
          status:message=>{status.textContent=message;},started:()=>{status.textContent='';}
        }));
        header.append(listen,status);
        const korean=element('p','reading-text',entry.korean);
        korean.lang='ko';
        letter.append(header,korean);
        if(entry.chinese) letter.append(element('p','reading-text reading-translation',entry.chinese));
        if(entry.vocabulary){
          const vocabulary=element('aside','letter-vocabulary');
          vocabulary.append(element('strong','','重点词汇'),element('p','reading-text',entry.vocabulary));
          letter.append(vocabulary);
        }
        details.append(letter);
        details.addEventListener('toggle',()=>{if(!details.open)stopAudio();});
        group.append(details);
      }
    }
    content.append(group);
  }
}
