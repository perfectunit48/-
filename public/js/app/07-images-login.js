      function compressImageDataUrl(dataUrl, maxDim = 2400, keepPng = false) {
        return new Promise((resolve) => {
          const img = new Image();
          img.onload = () => {
            try {
              const ratio = Math.min(1, maxDim / Math.max(img.width, img.height, 1));
              const w = Math.round(img.width * ratio);
              const h = Math.round(img.height * ratio);
              const c = document.createElement('canvas');
              c.width = w;
              c.height = h;
              const ctx = c.getContext('2d');
              ctx.imageSmoothingEnabled = true;
              ctx.imageSmoothingQuality = 'high';
              ctx.fillStyle = '#ffffff';
              ctx.fillRect(0, 0, w, h);
              ctx.drawImage(img, 0, 0, w, h);
              // 캡처(PNG)는 글자가 뭉개지지 않게 PNG 그대로 (너무 크면 JPEG) — 2026-12-12 인식 개선
              if (keepPng && /^data:image\/png/i.test(dataUrl)) {
                const png = c.toDataURL('image/png');
                if (png.length < 4.5 * 1024 * 1024) return resolve({ dataUrl: png, mimeType: 'image/png' });
              }
              resolve({ dataUrl: c.toDataURL('image/jpeg', keepPng ? 0.96 : 0.94), mimeType: 'image/jpeg' });
            } catch (e) {
              resolve({ dataUrl, mimeType: (String(dataUrl).match(/^data:([^;,]+)/) || [])[1] || 'image/jpeg' });
            }
          };
          img.onerror = () => resolve({ dataUrl, mimeType: (String(dataUrl).match(/^data:([^;,]+)/) || [])[1] || 'image/jpeg' });
          img.src = dataUrl;
        });
      }

      function readImageFiles(fileList, targetArray, previewId) {
        const files = Array.from(fileList || []);
        files.forEach(file => {
          if (!file.type.startsWith('image/')) return;
          const reader = new FileReader();
          reader.onload = async (ev) => {
            const compressed = await compressImageDataUrl(ev.target.result, 2400, true);
            targetArray.push({ name: file.name, dataUrl: compressed.dataUrl, mimeType: compressed.mimeType });
            renderImagePreviews(targetArray, previewId);
          };
          reader.readAsDataURL(file);
        });
      }

      // v321: 복사한 사진을 붙여 넣기(사용자 요청 12-31 "이미지 복붙도 넣어 달래"). 붙여넣기 버튼은 클립보드의 사진을 읽고,
      // 컴퓨터에서는 사진 칸을 누른 뒤 Ctrl+V, 메모 칸에 사진을 붙여 넣어도 제시문 사진으로 들어감. 학생 글·첨삭 칸은 사진 글자를 읽어 넣음.
      async function smPasteImagesTo(kind, files) {
        const list = Array.from(files || []).filter(f => f && /^image\//.test(f.type));
        if (!list.length) return false;
        if (kind === 'passage') readImageFiles(list, passageImages, 'passageImgPreview');
        else if (kind === 'guide') readImageFiles(list, guideImages, 'guideImgPreview');
        else if (kind === 'essay' || kind === 'feedback') ocrFilesToBox(kind, list);
        else return false;
        showToast(kind === 'passage' || kind === 'guide' ? `사진 ${list.length}장을 붙여 넣었어요.` : `사진 ${list.length}장을 붙여 넣었어요. 글자를 읽는 중이에요.`, 'success');
        return true;
      }
      async function smReadClipboardImages() {
        if (!navigator.clipboard || typeof navigator.clipboard.read !== 'function') return null;
        const items = await navigator.clipboard.read();
        const out = [];
        let n = 0;
        for (const it of items) {
          const type = (it.types || []).find(t => /^image\//.test(t));
          if (!type) continue;
          const blob = await it.getType(type);
          n += 1;
          out.push(new File([blob], `붙여넣은 사진 ${n}.${(type.split('/')[1] || 'png').replace('jpeg', 'jpg')}`, { type }));
        }
        return out;
      }
      document.addEventListener('click', async (e) => {
        const b = e.target.closest && e.target.closest('[data-paste-img]');
        if (!b) return;
        const kind = b.dataset.pasteImg;
        try {
          const files = await smReadClipboardImages();
          if (files === null) { showToast('이 브라우저는 버튼으로 붙여넣기를 못 해요. 사진 칸을 누르고 Ctrl+V(길게 눌러 붙여넣기)를 해 주세요.', 'info'); const z = document.querySelector(`[data-paste-zone="${kind}"]`); if (z) z.focus(); return; }
          if (!files.length) { showToast('복사한 사진이 없어요. 사진을 길게 눌러 복사한 뒤 다시 눌러 주세요.', 'info'); return; }
          await smPasteImagesTo(kind, files);
        } catch (err) {
          showToast('붙여넣기를 허용하지 않았거나 사진을 읽지 못했어요. 브라우저가 묻는 창에서 허용을 누르거나, 사진 칸을 누르고 Ctrl+V를 해 주세요.', 'warning');
        }
      });
      document.addEventListener('paste', (e) => {
        const files = Array.from((e.clipboardData && e.clipboardData.files) || []).filter(f => /^image\//.test(f.type));
        if (!files.length) return;
        const t = e.target;
        const zone = t && t.closest && t.closest('[data-paste-zone]');
        let kind = zone ? zone.dataset.pasteZone : (t && t.id === 'promptNoteInput' ? 'passage' : '');
        if (!kind) return; // 학생 글·첨삭 칸은 아래 자체 처리
        if (t && t.id === 'promptNoteInput' && (e.clipboardData.getData('text') || '').trim()) return;
        e.preventDefault();
        smPasteImagesTo(kind, files);
      });
      const ocrPhotos = { essay: [], feedback: [] };
      function renderImagePreviews(arr, previewId) {
        const el = document.getElementById(previewId);
        if (arr.length === 0) {
          el.innerHTML = previewId === 'passageImgPreview'
            ? '<span>제시문 캡처 이미지를 첨부하세요 (여러 장 가능)</span>'
            : '<span>해설이나 논제 질문 캡처 이미지를 첨부하세요</span>';
          return;
        }
        el.innerHTML = arr.map((img, idx) => `
          <div class="relative group">
            <img src="${img.dataUrl}" alt="${escapeHtml(img.name)}" data-zoom-img="${previewId}:${idx}" title="눌러서 크게 보기" class="cursor-zoom-in w-16 h-16 object-cover rounded-lg border border-slate-300 shadow-xs" />
            <button type="button" class="remove-prompt-img absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-rose-600 text-white text-[10px] font-bold flex items-center justify-center shadow" data-target="${previewId}" data-idx="${idx}">×</button>
          </div>
        `).join('');
      }

      window.smSetPassagePhotos = (imgs, guides) => { passageImages = imgs.slice(); guideImages = (guides || []).slice(); renderImagePreviews(passageImages, 'passageImgPreview'); renderImagePreviews(guideImages, 'guideImgPreview'); const b = document.getElementById('promptSummaryBox'); if (b) b.classList.add('hidden'); const o = document.getElementById('promptSummaryOutput'); if (o) o.value = ''; };
      // v275: 첨부한 사진을 눌러 크게 보기(폰에서도 글이 보이게, 위에 닫기, 스크롤)
      document.addEventListener('click', (e) => {
        const z = e.target.closest('[data-zoom-img]');
        if (!z) return;
        const [pid, ix] = String(z.dataset.zoomImg).split(':');
        const arr = pid === 'passageImgPreview' ? passageImages : pid === 'guideImgPreview' ? guideImages : (pid === 'ocr-essay' ? ocrPhotos.essay : pid === 'ocr-feedback' ? ocrPhotos.feedback : []);
        const im = arr[Number(ix)];
        if (!im) return;
        const ov = document.createElement('div');
        ov.className = 'fixed inset-0 z-[200] bg-black/90 flex flex-col';
        ov.setAttribute('role', 'dialog');
        ov.innerHTML = `<div class="flex items-center justify-between gap-2 px-3 py-2 bg-black/60 text-white shrink-0"><span class="text-xs truncate">${escapeHtml(im.name || '사진')} · 사진을 누르면 2배로 커져요</span><button type="button" class="w-9 h-9 inline-flex items-center justify-center rounded-lg hover:bg-white/10 text-xl" aria-label="닫기">×</button></div><div class="flex-1 overflow-auto p-2"><img src="${im.dataUrl}" alt="" class="cursor-zoom-in w-full h-auto max-w-[1100px] mx-auto rounded" /></div>`;
        const close = () => ov.remove();
        ov.querySelector('button').addEventListener('click', close);
        const big = ov.querySelector('img');
        big.addEventListener('click', () => { const on = big.classList.toggle('max-w-none'); big.style.width = on ? '200%' : ''; big.classList.toggle('w-full', !on); });
        ov.addEventListener('click', (ev) => { if (ev.target === ov) close(); });
        document.body.appendChild(ov);
      });
      document.getElementById('passageImgInput').addEventListener('change', (e) => {
        readImageFiles(e.target.files, passageImages, 'passageImgPreview');
        e.target.value = '';
      });
      document.getElementById('guideImgInput').addEventListener('change', (e) => {
        readImageFiles(e.target.files, guideImages, 'guideImgPreview');
        e.target.value = '';
      });

      document.addEventListener('click', (e) => {
        const rmBtn = e.target.closest('.remove-prompt-img');
        if (!rmBtn) return;
        const target = rmBtn.dataset.target;
        const idx = Number(rmBtn.dataset.idx);
        if (target === 'passageImgPreview') {
          passageImages.splice(idx, 1);
          renderImagePreviews(passageImages, 'passageImgPreview');
        } else {
          guideImages.splice(idx, 1);
          renderImagePreviews(guideImages, 'guideImgPreview');
        }
      });

      document.getElementById('clearPromptImgsBtn').addEventListener('click', () => {
        passageImages = [];
        guideImages = [];
        document.getElementById('promptNoteInput').value = '';
        document.getElementById('promptSummaryBox').classList.add('hidden');
        renderImagePreviews(passageImages, 'passageImgPreview');
        renderImagePreviews(guideImages, 'guideImgPreview');
      });

      function preprocessImageForOcr(dataUrl) {
        return new Promise((resolve) => {
          const img = new Image();
          img.onload = () => {
            try {
              const targetW = img.width < 2000 ? Math.min(2800, Math.round(img.width * 2.5)) : img.width;
              const scale = targetW / Math.max(img.width, 1);
              const w = Math.round(img.width * scale);
              const h = Math.round(img.height * scale);
              const canvas = document.createElement('canvas');
              canvas.width = w;
              canvas.height = h;
              const ctx = canvas.getContext('2d');
              ctx.fillStyle = '#ffffff';
              ctx.fillRect(0, 0, w, h);
              ctx.imageSmoothingEnabled = true;
              ctx.imageSmoothingQuality = 'high';
              ctx.drawImage(img, 0, 0, w, h);
              const imgData = ctx.getImageData(0, 0, w, h);
              const d = imgData.data;
              const hist = new Array(256).fill(0);
              const grays = new Uint8Array(w * h);
              for (let i = 0, p = 0; i < d.length; i += 4, p++) {
                const g = Math.round(0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]);
                grays[p] = g;
                hist[g]++;
              }
              // Otsu threshold for crisp text separation
              const total = grays.length;
              let sum = 0;
              for (let t = 0; t < 256; t++) sum += t * hist[t];
              let sumB = 0, wB = 0, maxVar = 0, threshold = 160;
              for (let t = 0; t < 256; t++) {
                wB += hist[t];
                if (wB === 0) continue;
                const wF = total - wB;
                if (wF === 0) break;
                sumB += t * hist[t];
                const mB = sumB / wB;
                const mF = (sum - sumB) / wF;
                const v = wB * wF * (mB - mF) * (mB - mF);
                if (v > maxVar) { maxVar = v; threshold = t; }
              }
              for (let i = 0, p = 0; i < d.length; i += 4, p++) {
                const v = grays[p] > threshold ? 255 : 0;
                d[i] = d[i + 1] = d[i + 2] = v;
              }
              ctx.putImageData(imgData, 0, 0);
              resolve(canvas.toDataURL('image/png'));
            } catch (e) {
              resolve(dataUrl);
            }
          };
          img.onerror = () => resolve(dataUrl);
          img.src = dataUrl;
        });
      }

      async function runBrowserOcr(dataUrl, onProgress) {
        const processed = await preprocessImageForOcr(dataUrl);
        if (window.Tesseract && typeof window.Tesseract.createWorker === 'function') {
          const worker = await window.Tesseract.createWorker('kor+eng', 1, {
            workerBlobURL: true,
            logger: (m) => {
              if (onProgress && m && typeof m.progress === 'number') {
                onProgress(m.status || 'recognizing', Math.round(m.progress * 100));
              }
            }
          });
          try {
            await worker.setParameters({ tessedit_pageseg_mode: '3' });
            const ret = await worker.recognize(processed);
            return {
              text: (ret && ret.data && ret.data.text) ? ret.data.text : '',
              confidence: (ret && ret.data && typeof ret.data.confidence === 'number') ? ret.data.confidence : 0
            };
          } finally {
            await worker.terminate();
          }
        }
        if (window.Tesseract && typeof window.Tesseract.recognize === 'function') {
          const ret = await window.Tesseract.recognize(processed, 'kor+eng');
          return {
            text: (ret && ret.data && ret.data.text) ? ret.data.text : '',
            confidence: (ret && ret.data && typeof ret.data.confidence === 'number') ? ret.data.confidence : 0
          };
        }
        throw new Error('OCR 엔진을 불러올 수 없습니다.');
      }

      function isReadableSentence(s) {
        const words = s.trim().split(/\s+/);
        if (words.length < 2) return false;
        // Reject OCR gibberish with many 1-3 letter uppercase/broken tokens
        const noisy = words.filter(w => /^[A-Z]{1,4}$/.test(w) || /^[^가-힣a-zA-Z0-9]{2,}$/.test(w)).length;
        if (noisy / words.length > 0.35) return false;
        const koChars = (s.match(/[가-힣]/g) || []).length;
        const enWords = (s.match(/[a-zA-Z]{3,}/g) || []).length;
        return koChars >= 6 || enWords >= 4;
      }

      function summarizeExtractedPromptText(passageRaw, guideRaw, noteText, avgConfidence = 100) {
        const cleanText = (raw) => String(raw || '')
          .replace(/[ \t]+/g, ' ')
          .replace(/\n{3,}/g, '\n\n')
          .trim();

        const pClean = cleanText(passageRaw);
        const gClean = cleanText(guideRaw);

        const splitSentences = (raw) => String(raw || '')
          .split(/(?<=[.!?。])\s+|\n+/)
          .map(s => s.replace(/\s+/g, ' ').trim())
          .filter(s => s.length >= 6 && isReadableSentence(s));

        const pSents = splitSentences(pClean);
        const gSents = splitSentences(gClean);
        const allSents = [...pSents, ...gSents];

        const totalLinesCount = (pClean + '\n' + gClean).split(/\n+/).filter(x => x.trim().length > 2).length;
        const readableRatio = totalLinesCount > 0 ? (allSents.length / totalLinesCount) : 0;

        if ((pClean || gClean) && (avgConfidence < 72 || readableRatio < 0.45 || allSents.length === 0)) {
          if (noteText) {
            return summarizeExtractedPromptText('', '', noteText, 100);
          }
          return `[인식 품질 안내] 첨부하신 이미지는 글자가 작거나 국·영문이 혼합된 시험지 형태여서, 브라우저 기본 OCR(인식률 ${Math.round(avgConfidence)}%)만으로는 문장이 깨져 정확한 요약이 어렵습니다.\n\n[해결 방법 2가지]\n1) 함께 첨부된 서버 패키지(tutor_server.zip) 폴더에 .env 파일(GEMINI_API_KEY=키)을 넣고 실행하시면 고성능 AI 모델(Gemini 2.5 Pro)이 시험지 사진도 정확히 읽고 요약합니다.\n2) 또는 '논술 기출' 탭의 PDF에서 제시문·논제 글자를 드래그해 복사한 뒤 위 입력 칸에 붙여넣고 '사진 반영하기'를 누르시면 즉시 깔끔하게 요약됩니다.`;
        }

        const stopWords = new Set(['있는', '하는', '되는', '대한', '통해', '위해', '그리고', '그러나', '따라서', '또한', '것이다', '제시문', '문제', '물음에', '답하시오', '논하시오', '서술하시오', 'the', 'and', 'for', 'that', 'with', 'this', 'from']);
        const freq = {};
        allSents.join(' ').replace(/[^가-힣a-zA-Z\s]/g, ' ').split(/\s+/).forEach(w => {
          const lw = w.toLowerCase();
          if (w.length >= 2 && !stopWords.has(lw) && !/^[A-Z]{1,3}$/.test(w)) {
            freq[w] = (freq[w] || 0) + 1;
          }
        });
        const topKeywords = Object.entries(freq)
          .sort((a, b) => b[1] - a[1])
          .slice(0, 8)
          .map(x => x[0]);

        const scoreSent = (s) => {
          let sc = Math.min(s.length, 120) * 0.1;
          topKeywords.forEach(k => { if (s.includes(k)) sc += 3; });
          return sc;
        };

        const questionSents = allSents
          .filter(s => /[?？]/.test(s) || /(요약|비교|대조|비판|평가|설명|서술|논하시오|답하시오|자\s*내외|관점|적용)/.test(s))
          .slice(0, 8);

        const passageCore = pSents
          .filter(s => !questionSents.includes(s))
          .sort((a, b) => scoreSent(b) - scoreSent(a))
          .slice(0, 10);

        const guideCore = gSents
          .filter(s => !questionSents.includes(s))
          .sort((a, b) => scoreSent(b) - scoreSent(a))
          .slice(0, 8);

        const sections = [];
        if (noteText) {
          const noteSents = splitSentences(noteText);
          if (noteSents.length >= 2 && !pClean && !gClean) {
            const nStop = new Set(['있는', '하는', '되는', '대한', '통해', '위해', '그리고', '그러나', '따라서', '또한', '것이다', '제시문', '문제', '물음에', '답하시오', '논하시오', '서술하시오']);
            const nFreq = {};
            noteText.replace(/[^가-힣a-zA-Z\s]/g, ' ').split(/\s+/).forEach(w => {
              if (w.length >= 2 && !nStop.has(w.toLowerCase())) nFreq[w] = (nFreq[w] || 0) + 1;
            });
            const nKws = Object.entries(nFreq).sort((a, b) => b[1] - a[1]).slice(0, 8).map(x => x[0]);
            const nQs = noteSents.filter(s => /[?？]/.test(s) || /(요약|비교|대조|비판|평가|설명|서술|논하시오|답하시오|자\s*내외|관점|적용)/.test(s)).slice(0, 4);
            const nCore = noteSents.filter(s => !nQs.includes(s)).slice(0, 5);
            if (nKws.length) sections.push(`[핵심 개념어]\n${nKws.join(', ')}`);
            if (nCore.length) sections.push(`[제시문 핵심 요약]\n${nCore.map(s => `• ${s}`).join('\n')}`);
            if (nQs.length) sections.push(`[질문(논제) 요구사항]\n${nQs.map(s => `• ${s}`).join('\n')}`);
            return sections.join('\n\n');
          }
          sections.push(`[선생님 메모]\n• ${noteText}`);
        }
        if (topKeywords.length > 0) {
          sections.push(`[핵심 개념어]\n${topKeywords.join(', ')}`);
        }
        if (passageCore.length > 0) {
          sections.push(`[제시문 핵심 요약]\n${passageCore.map(s => `• ${s}`).join('\n')}`);
        }
        if (questionSents.length > 0) {
          sections.push(`[질문(논제) 요구사항]\n${questionSents.map(s => `• ${s}`).join('\n')}`);
        }
        if (guideCore.length > 0) {
          sections.push(`[해설 핵심 포인트]\n${guideCore.map(s => `• ${s}`).join('\n')}`);
        }
        if (pSents.length > 0 || gSents.length > 0) {
          const cleanReadable = [
            pSents.length ? `[정리된 제시문 문장]\n${pSents.join('\n')}` : '',
            gSents.length ? `[정리된 해설·논제 문장]\n${gSents.join('\n')}` : ''
          ].filter(Boolean).join('\n\n');
          sections.push(cleanReadable);
        }

        return sections.join('\n\n') || '인식된 내용이 없습니다.';
      }

      // v305: 학생 글·첨삭 칸 사진 글자 읽기(사용자 요청 12-30 "사진만으로도 학생이 쓴 글이나 문제 텍스트 인식도 되게 하고 텍스트로도 가능하게, 복붙 가능하게")
      // 읽은 글은 칸에 그대로 들어가서 고치거나 복사할 수 있음. 칸에 글이 있으면 그 아래에 이어 붙임.
      const OCR_TARGET = { essay: 'studentEssayInput', feedback: 'teacherFeedbackInput' };
      const ocrBusy = {};
      // v316: 글자를 읽은 사진도 칸 위에 그대로 보여 줌(눌러서 크게 보기, ×로 빼기). 사진을 빼도 읽어 넣은 글은 그대로 둠.
      function renderOcrPhotos(kind) {
        const el = document.querySelector(`[data-ocr-photos="${kind}"]`);
        if (!el) return;
        el.innerHTML = ocrPhotos[kind].map((im, i) => `<div class="ocr-photo"><img src="${im.dataUrl}" alt="${escapeHtml(im.name || '사진')}" data-zoom-img="ocr-${kind}:${i}" title="눌러서 크게 보기"><button type="button" data-ocr-photo-rm="${kind}:${i}" aria-label="사진 빼기">×</button></div>`).join('');
      }
      window.smClearOcrPhotos = () => { ['essay', 'feedback'].forEach(k => { ocrPhotos[k] = []; renderOcrPhotos(k); }); };
      document.addEventListener('click', (e) => {
        const b = e.target.closest && e.target.closest('[data-ocr-photo-rm]');
        if (!b) return;
        const [k, i] = String(b.dataset.ocrPhotoRm).split(':');
        if (!ocrPhotos[k]) return;
        ocrPhotos[k].splice(Number(i), 1);
        renderOcrPhotos(k);
      });
      function ocrSetStatus(kind, msg, tone) {
        const el = document.querySelector(`[data-ocr-status="${kind}"]`);
        if (!el) return;
        el.textContent = msg;
        el.classList.toggle('is-err', tone === 'err');
        el.classList.toggle('is-ok', tone === 'ok');
      }
      async function ocrFilesToBox(kind, files, readyImages) {
        // readyImages: 이미 만든 사진({dataUrl, mimeType})을 바로 읽을 때(v314 사진 예시)
        const list = readyImages ? readyImages.slice(0, 8) : Array.from(files || []).filter(f => f && /^image\//.test(f.type)).slice(0, 8);
        if (!list.length) return false;
        if (ocrBusy[kind]) { showToast('사진을 읽는 중이에요. 끝나면 다시 올려 주세요.', 'info'); return false; }
        if (!USE_LOCAL_NODE_SERVER) { showToast('사진 글자 읽기는 로그인한 뒤 쓸 수 있어요.', 'warning'); return false; }
        ocrBusy[kind] = true;
        const ta = document.getElementById(OCR_TARGET[kind]);
        const shown = [];
        ocrSetStatus(kind, `사진 ${list.length}장의 글자를 읽는 중이에요. 보통 10~30초 걸려요...`);
        try {
          const images = [];
          if (readyImages) list.forEach(x => { images.push({ dataUrl: x.dataUrl, mimeType: x.mimeType || 'image/jpeg' }); shown.push({ name: x.name || '사진', dataUrl: x.dataUrl }); });
          else for (const f of list) {
            const raw = await new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = no; r.readAsDataURL(f); });
            const c = await compressImageDataUrl(raw, 2400, true);
            images.push({ dataUrl: c.dataUrl, mimeType: c.mimeType });
            shown.push({ name: f.name || '사진', dataUrl: c.dataUrl });
          }
          ocrPhotos[kind] = ocrPhotos[kind].concat(shown).slice(-8);
          renderOcrPhotos(kind);
          const r = await fetch('/api/ocr-text', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ kind, images }) });
          const d = await r.json().catch(() => null);
          if (!r.ok || !d || !d.ok || !d.text) {
            const why = (d && d.reason) || `HTTP ${r.status}`;
            recordDebugLog('ERROR', '사진 글자 읽기', why);
            ocrSetStatus(kind, `글자를 읽지 못했어요. ${why}`, 'err');
            return false;
          }
          if (ta) {
            const cur = ta.value.trim();
            ta.value = cur ? `${cur}\n\n${d.text}` : d.text;
            ta.dispatchEvent(new Event('input', { bubbles: true }));
          }
          const unsure = (d.text.match(/\[\?/g) || []).length;
          ocrSetStatus(kind, unsure ? `글자를 넣었어요. [?] 표시 ${unsure}곳은 사진을 보고 고쳐 주세요.` : '글자를 넣었어요. 틀린 글자가 있으면 칸에서 바로 고치면 돼요.', 'ok');
          if (d.cached && !readyImages) showToast('전에 읽은 같은 사진이라 저장된 결과를 넣었어요. AI는 다시 쓰지 않았어요.', 'info');
          return true;
        } catch (e) {
          recordDebugLog('ERROR', '사진 글자 읽기', e.message || String(e));
          ocrSetStatus(kind, '글자를 읽지 못했어요. 인터넷 연결을 확인하고 다시 올려 주세요.', 'err');
          return false;
        } finally {
          ocrBusy[kind] = false;
        }
      }
      window.smOcrImages = (kind, images) => ocrFilesToBox(kind, null, images);
      window.smOcrSetStatus = ocrSetStatus;
      document.querySelectorAll('[data-ocr-file]').forEach(inp => inp.addEventListener('change', (e) => { ocrFilesToBox(inp.dataset.ocrFile, e.target.files); e.target.value = ''; }));
      // 캡처한 사진을 칸에 바로 붙여 넣어도 글자를 읽음(글은 평소처럼 붙여 넣어짐)
      Object.entries(OCR_TARGET).forEach(([kind, id]) => {
        const ta = document.getElementById(id);
        if (!ta) return;
        ta.addEventListener('paste', (e) => {
          const items = Array.from((e.clipboardData && e.clipboardData.files) || []).filter(f => /^image\//.test(f.type));
          if (!items.length) return;
          if ((e.clipboardData.getData('text') || '').trim()) return;
          e.preventDefault();
          ocrFilesToBox(kind, items);
        });
      });
      // 복사 버튼: 칸의 글을 그대로 복사
      document.addEventListener('click', async (e) => {
        const b = e.target.closest && e.target.closest('[data-copy-from]');
        if (!b) return;
        const el = document.getElementById(b.dataset.copyFrom);
        const v = el ? el.value : '';
        if (!v.trim()) { showToast('복사할 글이 없어요.', 'info'); return; }
        try { await navigator.clipboard.writeText(v); showToast('복사했어요.', 'success'); }
        catch (err) { try { el.focus(); el.select(); document.execCommand('copy'); showToast('복사했어요.', 'success'); } catch (e2) { showToast('복사하지 못했어요. 글을 길게 눌러 복사해 주세요.', 'warning'); } }
      });

      document.getElementById('summarizePromptBtn').addEventListener('click', async () => {
        const note = document.getElementById('promptNoteInput').value.trim();
        if (passageImages.length === 0 && guideImages.length === 0 && !note) {
          showToast('제시문/해설 스크린샷을 첨부하거나 메모를 입력해 주세요.', 'warning');
          return;
        }
        const btn = document.getElementById('summarizePromptBtn');
        const outBox = document.getElementById('promptSummaryBox');
        const outArea = document.getElementById('promptSummaryOutput');

        btn.disabled = true;
        outBox.classList.remove('hidden');
        outArea.value = (passageImages.length + guideImages.length) ? '사진 속 글자를 읽고 정리하는 중이에요. 사진 한두 장이면 보통 20~40초 걸려요...' : '붙여 넣은 제시문·논제를 정리하는 중이에요. 보통 20~40초 걸려요...';
        btn.innerHTML = '<i data-lucide="loader-2" class="w-4 h-4 animate-spin"></i><span>사진 읽는 중...</span>';
        safeIcons();

        let summaryText = '';
        let ocrError = '';
        const totalImgs = passageImages.length + guideImages.length;

        let serverAiError = '';
        // v305: 사진 없이 글만 붙여 넣어도 서버 AI가 정리(예전엔 낱말 세기 요약만 돼서 논제 분석이 틀리거나 요약이 아쉬웠음)
        if (USE_LOCAL_NODE_SERVER && (totalImgs > 0 || note.length >= 20)) {
          try {
            const r = await fetch('/api/reflect-photos', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ passageImages, guideImages, note })
            });
            if (r.ok) {
              const d = await r.json();
              if (d && d.ok && d.summary) {
                summaryText = d.summary;
                if (d.cached) showToast('전에 정리한 같은 사진이라 저장된 결과를 바로 보여 드려요. AI는 다시 쓰지 않았어요.', 'info');
              } else if (d && d.reason) {
                serverAiError = d.reason;
                recordDebugLog('ERROR', '서버 AI 사진인식', d.reason);
              }
            } else {
              serverAiError = `HTTP ${r.status}`;
              recordDebugLog('ERROR', '서버 AI 사진인식', serverAiError);
            }
          } catch (e) {
            serverAiError = e.message || String(e);
            recordDebugLog('ERROR', '서버 사진인식', serverAiError);
          }
        }
        if (!summaryText && serverAiError && totalImgs > 0) {
          outArea.value = `[서버 AI 인식 오류] ${serverAiError}\n\n• API 키는 연결되어 있으나 모델 호출 중 오류가 발생했습니다. 잠시 후 다시 시도하거나 상단 벌레 아이콘 로그를 확인해 주세요.`;
          showToast('서버 AI 연결 상태를 확인해 주세요 (상단 벌레 아이콘 참고).', 'warning');
          btn.disabled = false;
          btn.innerHTML = '<i data-lucide="sparkles" class="w-4 h-4"></i><span>사진 반영하기</span>';
          safeIcons();
          return;
        }
        if (!summaryText && totalImgs > 0) {
          try {
            let pRaw = '';
            let gRaw = '';
            let confSum = 0;
            let idx = 0;
            for (const img of passageImages) {
              idx++;
              const res = await runBrowserOcr(img.dataUrl, (status, pct) => {
                btn.innerHTML = `<i data-lucide="loader-2" class="w-4 h-4 animate-spin"></i><span>제시문 분석 (${idx}/${totalImgs}) ${pct}%</span>`;
                safeIcons();
              });
              if (res.text) pRaw += '\n' + res.text;
              confSum += res.confidence;
            }
            for (const img of guideImages) {
              idx++;
              const res = await runBrowserOcr(img.dataUrl, (status, pct) => {
                btn.innerHTML = `<i data-lucide="loader-2" class="w-4 h-4 animate-spin"></i><span>해설 분석 (${idx}/${totalImgs}) ${pct}%</span>`;
                safeIcons();
              });
              if (res.text) gRaw += '\n' + res.text;
              confSum += res.confidence;
            }
            summaryText = summarizeExtractedPromptText(pRaw, gRaw, note, confSum / totalImgs);
          } catch (err) {
            ocrError = err && err.message ? err.message : '인식 처리 중 오류';
            recordDebugLog('ERROR', '사진 인식', ocrError);
            summaryText = '';
          }
        }

        if (!summaryText) {
          if (note) {
            summaryText = summarizeExtractedPromptText('', '', note, 100);
          } else {
            outArea.value = `사진 인식 중 문제가 발생했습니다 (${ocrError || '네트워크 또는 이미지 형식 확인 필요'}).\n선명한 이미지로 다시 시도하거나, 이 칸에 제시문·논제 핵심 내용을 직접 붙여넣으시면 강점·약점 분석에 바로 반영됩니다.`;
            showToast('사진 글자 인식에 실패했습니다. 안내 내용을 확인해 주세요.', 'warning');
            btn.disabled = false;
            btn.innerHTML = '<i data-lucide="sparkles" class="w-4 h-4"></i><span>사진 반영하기</span>';
            safeIcons();
            return;
          }
        }

        outArea.value = smTidySummary(summaryText);
        btn.disabled = false;
        btn.innerHTML = '<i data-lucide="sparkles" class="w-4 h-4"></i><span>사진 반영하기</span>';
        safeIcons();
        showToast('사진 내용을 반영해 요약을 완료했습니다.', 'success');
      });

      // Auth: Login & Signup Tabs
      function switchAuthTab(mode) {
        const isLogin = mode === 'login';
        const rp = document.getElementById('recoverPanel');
        if (rp) rp.classList.add('hidden');
        const tb = document.querySelector('#loginScreen .lp-tabs');
        if (tb) tb.classList.remove('hidden');
        document.getElementById('loginForm').classList.toggle('hidden', !isLogin);
        document.getElementById('signupForm').classList.toggle('hidden', isLogin);
        document.getElementById('authTabLogin').className = isLogin
          ? 'py-2 rounded-lg bg-white text-violet-700 shadow-xs text-xs sm:text-sm font-bold transition'
          : 'py-2 rounded-lg text-slate-600 hover:text-slate-900 text-xs sm:text-sm font-semibold transition';
        document.getElementById('authTabSignup').className = !isLogin
          ? 'py-2 rounded-lg bg-white text-violet-700 shadow-xs text-xs sm:text-sm font-bold transition'
          : 'py-2 rounded-lg text-slate-600 hover:text-slate-900 text-xs sm:text-sm font-semibold transition';
        document.getElementById('loginErrorMsg').classList.add('hidden');
        document.getElementById('signupErrorMsg').classList.add('hidden');
      }

      document.getElementById('authTabLogin').addEventListener('click', () => switchAuthTab('login'));
      document.getElementById('authTabSignup').addEventListener('click', () => switchAuthTab('signup'));

      function renderSavedAccountsChips() {
        const accounts = getSavedAccounts();
        const ids = Object.keys(accounts);
        const box = document.getElementById('savedAccountsBox');
        const list = document.getElementById('savedAccountsList');
        if (ids.length === 0) {
          box.classList.add('hidden');
          return;
        }
        box.classList.remove('hidden');
        list.innerHTML = ids.map(id => {
          const acc = typeof accounts[id] === 'object' ? accounts[id] : { name: id };
          return `<button type="button" class="saved-account-chip px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-indigo-50 hover:text-indigo-700 text-xs font-semibold text-slate-700 transition" data-uid="${escapeHtml(id)}">${escapeHtml(acc.name || id)} (${escapeHtml(id)})</button>`;
        }).join('');
      }

      function completeLogin(uid, remember) {
        currentUserId = uid;
        state = loadStateForUser(uid);
        try {
          sessionStorage.setItem(SESSION_USER_KEY, uid);
          if (remember) safeSetItem(REMEMBER_KEY, uid);
          else safeRemoveItem(REMEMBER_KEY);
        } catch (e) {}
        const accounts = getSavedAccounts();
        const acc = accounts[uid];
        const displayName = (acc && typeof acc === 'object' && acc.name) ? acc.name : uid;
        document.getElementById('loggedInUserBadge').textContent = displayName;
        var _lsHide=document.getElementById('loginScreen');if(_lsHide){_lsHide.classList.add('hidden');_lsHide.style.display='none';}
        const pubV = document.getElementById('publicLandingView'); if (pubV) pubV.classList.add('hidden');
        const ah = document.getElementById('appHeader'); if (ah) ah.classList.remove('hidden');
        const am = document.getElementById('appMain'); if (am) am.classList.remove('hidden');
        const mb = document.getElementById('mobileBottomNav'); if (mb) mb.classList.remove('hidden');
        const sugBtn = document.getElementById('openSuggestionBtn'); if (sugBtn) sugBtn.classList.remove('hidden');
        if (typeof updateStudioVisibility === 'function') updateStudioVisibility();
        if (typeof updateSubjectExamMode === 'function') updateSubjectExamMode();
        if (typeof fetchNotices === 'function') fetchNotices();
        if (typeof syncSystemStatus === 'function') syncSystemStatus();
        renderAll();
        if (typeof switchTab === 'function') switchTab('today');
        if (typeof restoreDraftInputs === 'function') restoreDraftInputs();
        if (typeof USE_LOCAL_NODE_SERVER !== 'undefined' && USE_LOCAL_NODE_SERVER) {
          const curLoginAt = safeGetItem(LOGIN_AT_KEY) || '0';
          fetch(`/api/state/${encodeURIComponent(uid)}?loginAt=${encodeURIComponent(curLoginAt)}`).then(r => {
            if (r.status === 401 && !window._smReauthPrompted) {
              window._smReauthPrompted = true;
              if (typeof window.setSmAuthToken === 'function') window.setSmAuthToken('');
              if (typeof showToast === 'function') showToast('보안 강화(v156)로 인해 다시 로그인해 주세요.', 'info');
              if (typeof performGlobalLogoutClient === 'function') performGlobalLogoutClient(false);
              return null;
            }
            return r.ok ? r.json() : null;
          }).then(d => {
            if (!d) return;
            if (d.forceLogout) {
              performGlobalLogoutClient(true);
              return;
            }
            if (d.ok && d.state && Array.isArray(d.state.students)) {
              _cloudLastPull = Date.now();
              cloudAdoptServerState(uid, d.state);
              if (typeof updateStudioVisibility === 'function') updateStudioVisibility();
              if (typeof updateSubjectExamMode === 'function') updateSubjectExamMode();
              renderAll();
            }
          }).catch(() => {});
        }
      }

      document.getElementById('savedAccountsList').addEventListener('click', (e) => {
        const chip = e.target.closest('.saved-account-chip');
        if (chip) {
          const uid = chip.dataset.uid;
          switchAuthTab('login');
          document.getElementById('loginIdInput').value = uid;
          const accounts = getSavedAccounts();
          const acc = accounts[uid];
          const rememberChecked = document.getElementById('rememberMeCheckbox').checked;
          if (rememberChecked && acc && typeof acc === 'object' && acc.pw && acc.remembered !== false) {
            document.getElementById('loginPwInput').value = acc.pw;
          } else {
            document.getElementById('loginPwInput').value = '';
            document.getElementById('loginPwInput').focus();
          }
        }
      });

      // 사람 확인(v213): 서버가 needCaptcha로 답하면 그림을 보여 주고, 다음 로그인 때 토큰과 입력한 숫자를 같이 보냄
      let _loginCaptchaToken = '';
      function showLoginCaptcha(cap) {
        const box = document.getElementById('loginCaptchaBox');
        if (!box || !cap || !cap.token) return;
        _loginCaptchaToken = cap.token;
        document.getElementById('loginCaptchaImg').src = cap.image;
        const inp = document.getElementById('loginCaptchaInput');
        inp.value = '';
        inp.required = true;
        box.classList.remove('hidden');
      }
      function hideLoginCaptcha() {
        _loginCaptchaToken = '';
        const box = document.getElementById('loginCaptchaBox');
        if (box) box.classList.add('hidden');
        const inp = document.getElementById('loginCaptchaInput');
        if (inp) { inp.value = ''; inp.required = false; }
      }
      document.getElementById('loginCaptchaInput').addEventListener('input', (ev) => { ev.target.value = ev.target.value.replace(/[^0-9]/g, '').slice(0, 5); });
      document.getElementById('loginCaptchaRefresh').addEventListener('click', async () => {
        try {
          const r = await fetch('/api/login-captcha', { cache: 'no-store' });
          const d = await r.json().catch(() => ({}));
          if (d && d.captcha) { showLoginCaptcha(d.captcha); document.getElementById('loginCaptchaInput').focus(); }
        } catch (err) {}
      });

      document.getElementById('loginForm').addEventListener('submit', async (e) => {
        e.preventDefault();
        const uid = document.getElementById('loginIdInput').value.trim();
        const pw = document.getElementById('loginPwInput').value;
        const remember = document.getElementById('rememberMeCheckbox').checked;
        const errEl = document.getElementById('loginErrorMsg');
        errEl.classList.add('hidden');

        const accounts = getSavedAccounts();
        let record = accounts[uid];

        if (USE_LOCAL_NODE_SERVER) {
          let tsToken = '';
          try {
            tsToken = window.smTurnstileToken ? await window.smTurnstileToken(e.target.querySelector('button[type="submit"]') || e.target) : '';
          } catch (tsErr) {
            errEl.textContent = window.smTurnstileFailText();
            errEl.classList.remove('hidden');
            return;
          }
          try {
            const res = await fetch('/api/login', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(Object.assign({ userId: uid, pw }, tsToken ? { cfTurnstileToken: tsToken } : {}, _loginCaptchaToken ? { captchaToken: _loginCaptchaToken, captchaAnswer: document.getElementById('loginCaptchaInput').value.trim() } : {}))
            });
            const data = await res.json().catch(() => ({}));
            if (data && data.needCaptcha) {
              showLoginCaptcha(data.captcha);
              errEl.textContent = data.error || '그림 속 숫자 5개를 입력해 주세요.';
              errEl.classList.remove('hidden');
              document.getElementById('loginCaptchaInput').focus();
              return;
            }
            // 그림은 한 번만 쓸 수 있어서, 비밀번호가 또 틀리면 다음 시도 때 서버가 새 그림을 줌
            _loginCaptchaToken = '';
            if (data && data.captcha && data.captcha.token) showLoginCaptcha(data.captcha);
            if (res.ok && data.ok) {
              hideLoginCaptcha();
              if (data.token && typeof window.setSmAuthToken === 'function') window.setSmAuthToken(data.token);
              accounts[uid] = { name: data.name || uid, pw: '', remembered: Boolean(remember) };
              saveAccounts(accounts);
              if (data.state && Array.isArray(data.state.students)) {
                safeSetItem(getUserStorageKey(uid), JSON.stringify(data.state));
                cloudSetBase(uid, data.state);
              }
              safeRemoveItem(EXPLICIT_LOGOUT_KEY);
              safeSetItem(LOGIN_AT_KEY, String(data.loginAt || Date.now()));
              completeLogin(uid, remember);
              broadcastSameDeviceAuth('login', uid);
              showToast('로그인되었습니다. 서버에 저장된 데이터를 불러왔어요.', 'success');
              return;
            } else if (res.status === 401 || res.status === 403 || res.status === 404 || res.status === 429 || res.status === 400) {
              errEl.textContent = data.error || '아이디 또는 비밀번호를 확인해 주세요.';
              errEl.classList.remove('hidden');
              return;
            }
          } catch (err) {}
        }

        if (!record) {
          errEl.textContent = '등록되지 않은 아이디입니다. 회원가입 탭에서 먼저 가입해 주세요.';
          errEl.classList.remove('hidden');
          return;
        }
        const storedPw = typeof record === 'object' ? record.pw : record;
        if (storedPw && storedPw !== pw) {
          errEl.textContent = '비밀번호가 일치하지 않습니다.';
          errEl.classList.remove('hidden');
          return;
        }
        if (typeof record === 'object') {
          accounts[uid] = { ...record, pw: remember ? (pw || record.pw || '') : '', remembered: Boolean(remember) };
          saveAccounts(accounts);
        }
        safeRemoveItem(EXPLICIT_LOGOUT_KEY);
        safeSetItem(LOGIN_AT_KEY, String(Date.now()));
        completeLogin(uid, remember);
        broadcastSameDeviceAuth('login', uid);
        showToast('로그인되었습니다. 저장된 데이터를 불러왔어요.', 'success');
      });

      document.getElementById('signupForm').addEventListener('submit', async (e) => {
        e.preventDefault();
        const name = document.getElementById('signupNameInput').value.trim();
        const uid = document.getElementById('signupIdInput').value.trim();
        const pw = document.getElementById('signupPwInput').value;
        const pw2 = document.getElementById('signupPwConfirmInput').value;
        const errEl = document.getElementById('signupErrorMsg');
        errEl.classList.add('hidden');

        const agreeEl = document.getElementById('signupAgreeInput');
        if (agreeEl && !agreeEl.checked) {
          errEl.textContent = '개인정보 수집·이용에 동의해 주세요.';
          errEl.classList.remove('hidden');
          return;
        }
        if (uid.length < 3) {
          errEl.textContent = '아이디는 3자 이상 입력해 주세요.';
          errEl.classList.remove('hidden');
          return;
        }
        if (pw.length < 4) {
          errEl.textContent = '비밀번호는 4자 이상 입력해 주세요.';
          errEl.classList.remove('hidden');
          return;
        }
        if (pw !== pw2) {
          errEl.textContent = '비밀번호 확인이 일치하지 않습니다.';
          errEl.classList.remove('hidden');
          return;
        }
        const accounts = getSavedAccounts();
        if (accounts[uid]) {
          errEl.textContent = '이미 있는 아이디입니다. 다른 아이디를 사용하거나 로그인해 주세요.';
          errEl.classList.remove('hidden');
          showToast('이미 있는 아이디입니다.', 'warning');
          return;
        }
        const signupEmail = ((document.getElementById('signupEmailInput') || {}).value || '').trim().toLowerCase();
        const emailProof = window._signupEmailProof;
        if (signupEmail && (!emailProof || emailProof.email !== signupEmail)) {
          errEl.textContent = '이메일 인증번호 확인을 먼저 마쳐 주세요. 이메일은 비워 두어도 가입할 수 있어요.';
          errEl.classList.remove('hidden');
          return;
        }
        if (USE_LOCAL_NODE_SERVER) {
          let tsToken = '';
          try {
            tsToken = window.smTurnstileToken ? await window.smTurnstileToken(e.target.querySelector('button[type="submit"]') || e.target) : '';
          } catch (tsErr) {
            errEl.textContent = window.smTurnstileFailText();
            errEl.classList.remove('hidden');
            return;
          }
          try {
            const res = await fetch('/api/signup', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(Object.assign({ userId: uid, name, pw, state: getDefaultState() }, signupEmail ? { email: signupEmail, emailProof: emailProof.proof } : {}, tsToken ? { cfTurnstileToken: tsToken } : {}))
            });
            const data = await res.json().catch(() => ({}));
            if (res.ok && data.token && typeof window.setSmAuthToken === 'function') {
              window.setSmAuthToken(data.token);
            }
            if (res.ok && data.loginAt) {
              safeSetItem(LOGIN_AT_KEY, String(data.loginAt));
            }
            if (!res.ok) {
              errEl.textContent = data.error || '회원가입에 실패했습니다.';
              errEl.classList.remove('hidden');
              showToast(data.error || '회원가입 실패', 'warning');
              return;
            }
          } catch (err) {}
        }
        accounts[uid] = { name, pw: '' };
        saveAccounts(accounts);
        safeRemoveItem(EXPLICIT_LOGOUT_KEY);
        safeSetItem(LOGIN_AT_KEY, String(Date.now()));
        completeLogin(uid, true);
        broadcastSameDeviceAuth('login', uid);
        e.target.reset();
        showToast(`${name} 선생님, 회원가입이 완료되었습니다!`, 'success');
      });

      const AUTH_SYNC_EVT_KEY = 'tutor_auth_sync_evt_v1';
      let authChannel = null;
      try {
        if ('BroadcastChannel' in window) authChannel = new BroadcastChannel('tutor_auth_channel_v1');
      } catch (e) {}

      function broadcastSameDeviceAuth(type, uid) {
        const payload = { type, userId: uid || '', ts: Date.now() };
        try { if (authChannel) authChannel.postMessage(payload); } catch (e) {}
        try { window.localStorage.setItem(AUTH_SYNC_EVT_KEY, JSON.stringify(payload)); } catch (e) {}
      }

      function handleSameDeviceAuthEvent(payload) {
        if (!payload || !payload.type) return;
        if (payload.type === 'logout') {
          if (currentUserId) performGlobalLogoutClient(false, true);
        } else if (payload.type === 'login' && payload.userId) {
          if (currentUserId !== payload.userId) {
            try { safeRemoveItem(EXPLICIT_LOGOUT_KEY); } catch (e) {}
            safeSetItem(LOGIN_AT_KEY, String(Date.now()));
            completeLogin(payload.userId, false);
          }
        } else if (payload.type === 'who' && currentUserId) {
          try { if (authChannel) authChannel.postMessage({ type: 'login', userId: currentUserId, ts: Date.now() }); } catch (e) {}
        }
      }

      if (authChannel) {
        authChannel.addEventListener('message', (e) => handleSameDeviceAuthEvent(e.data));
      }
      window.addEventListener('storage', (e) => {
        if (e.key === AUTH_SYNC_EVT_KEY && e.newValue) {
          try { handleSameDeviceAuthEvent(JSON.parse(e.newValue)); } catch (err) {}
        }
      });


      window._korMockSessionSeq = (window._korMockSessionSeq || 0) + 1;
      window.resetStudioWorkspace = function() {
        window._korMockSessionSeq = (window._korMockSessionSeq || 0) + 1;
        try {
          if (typeof lastGeneratedKorMock !== 'undefined') lastGeneratedKorMock = null;
          const rw = document.getElementById('korGenResultWrap'); if (rw) rw.classList.add('hidden');
          const pw = document.getElementById('korMockProgressWrap'); if (pw) pw.classList.add('hidden');
          const pb = document.getElementById('korMockProgressBar'); if (pb) pb.style.width = '0%';
          const st = document.getElementById('korGenStatusText'); if (st) st.textContent = '';
          const pp = document.getElementById('korMockPaperPreview'); if (pp) pp.innerHTML = '';
          const ap = document.getElementById('korMockAnswerPreview'); if (ap) ap.innerHTML = '';
          const ti = document.getElementById('korGenTitleInput'); if (ti) ti.value = '';
          const pi = document.getElementById('korGenPromptInput'); if (pi) pi.value = '';
          const sb = document.getElementById('korGenSubmitBtn'); if (sb) sb.disabled = false;
        } catch (e) {}
      };
      function performGlobalLogoutClient(isRemote, fromSameDeviceTab) {
        const hadUser = Boolean(currentUserId);
        try {
          safeSetItem(EXPLICIT_LOGOUT_KEY, '1');
          safeRemoveItem(REMEMBER_KEY);
          safeRemoveItem(LOGIN_AT_KEY);
          sessionStorage.removeItem(SESSION_USER_KEY);
        } catch (e) {}
        currentUserId = null;
        { const mo = document.getElementById('maintenanceOverlay'); if (mo) { mo.classList.add('hidden'); mo.classList.remove('flex'); } }
        if (typeof window.resetStudioWorkspace === 'function') window.resetStudioWorkspace();
        const lp = document.getElementById('loginPwInput');
        if (lp) lp.value = '';
        switchAuthTab('login');
        renderSavedAccountsChips();
        if (typeof updateStudioVisibility === 'function') updateStudioVisibility();
        if (typeof updateSubjectExamMode === 'function') updateSubjectExamMode();
        var _lsHide = document.getElementById('loginScreen');
        if (_lsHide) { _lsHide.classList.add('hidden'); _lsHide.style.display = 'none'; }
        const pubV = document.getElementById('publicLandingView'); if (pubV) pubV.classList.remove('hidden');
        const ah = document.getElementById('appHeader'); if (ah) ah.classList.add('hidden');
        const am = document.getElementById('appMain'); if (am) am.classList.add('hidden');
        const mb = document.getElementById('mobileBottomNav'); if (mb) mb.classList.add('hidden');
        const sb = document.getElementById('openSuggestionBtn'); if (sb) sb.classList.add('hidden');
        if (fromSameDeviceTab && hadUser && typeof showToast === 'function') {
          showToast('같은 기기의 다른 창에서 로그아웃되어 함께 로그아웃되었습니다.', 'info');
        }
      }

      document.getElementById('logoutBtn').addEventListener('click', () => {
        performGlobalLogoutClient(false, false);
        broadcastSameDeviceAuth('logout', '');
        if (typeof showToast === 'function') {
          showToast('이 기기에서 모두 로그아웃되었습니다. 다시 로그인하기 전까지 자동 로그인되지 않습니다.', 'success');
        }
      });

      // Public Landing View Handlers
      const bindPubModal = (openId, modalId, closeId) => {
        const m = document.getElementById(modalId);
        const ob = document.getElementById(openId);
        const cb = document.getElementById(closeId);
        if (!m || !ob || !cb) return;
        ob.addEventListener('click', () => { m.classList.remove('hidden'); m.classList.add('flex'); });
        cb.addEventListener('click', () => { m.classList.add('hidden'); m.classList.remove('flex'); });
        m.addEventListener('click', (e) => { if (e.target === m) { m.classList.add('hidden'); m.classList.remove('flex'); } });
      };
      bindPubModal('openFooterGuideBtn', 'footerGuideModal', 'closeFooterGuideBtn');
      bindPubModal('openFooterContactBtn', 'footerContactModal', 'closeFooterContactBtn');
      bindPubModal('openFooterPrivacyBtn', 'privacyModal', 'closePrivacyBtn');
      { const _pb = document.getElementById('openSignupPrivacyBtn'); const _pm = document.getElementById('privacyModal');
        if (_pb && _pm) _pb.addEventListener('click', (e) => { e.preventDefault(); _pm.classList.remove('hidden'); _pm.classList.add('flex'); }); }
      document.addEventListener('keydown', (e) => { if (e.key === 'Escape') { const _pm = document.getElementById('privacyModal'); if (_pm && !_pm.classList.contains('hidden')) { _pm.classList.add('hidden'); _pm.classList.remove('flex'); } } });

      const openLoginBtn = document.getElementById('openTeacherLoginBtn');
      if (openLoginBtn) {
        openLoginBtn.addEventListener('click', () => {
          var _lsShow=document.getElementById('loginScreen');if(_lsShow){_lsShow.classList.remove('hidden');_lsShow.classList.add('flex');_lsShow.style.display='flex';}
        });
      }
      const closeLoginBackBtn = document.getElementById('closeLoginToPublicBtn');
      if (closeLoginBackBtn) {
        closeLoginBackBtn.addEventListener('click', () => {
          var _lsHide=document.getElementById('loginScreen');if(_lsHide){_lsHide.classList.add('hidden');_lsHide.style.display='none';}
        });
      }

      try {
        const qUniv = new URLSearchParams(location.search).get('univ');
        const pubSel = document.getElementById('pubUnivSelect');
        if (qUniv && pubSel && Array.from(pubSel.options).some(o => o.value === qUniv)) {
          pubSel.value = qUniv;
          const sec = document.getElementById('pubSearch');
          if (sec) sec.scrollIntoView({ behavior: 'smooth' });
        }
      } catch (e) {}
      const pubSearchBtn = document.getElementById('pubSearchBtn');
      if (pubSearchBtn) {
        pubSearchBtn.addEventListener('click', () => {
          // v260: 보고서 대신 2026학년도 논술 문제·제시문(사용자 요청 12-28 "2026학년도 문제 보여주는거로 바꿔줘"). 로그인 없이 서버에 적힌 파일만 엶
          const uKey = document.getElementById('pubUnivSelect').value;
          const univ = EXAM_UNIV_DATA.find(u => u.id === uKey) || EXAM_UNIV_DATA[0];
          const item = PRESET_EXAM_PDFS[`${uKey}_2026`];
          const out = document.getElementById('pubSearchOutput');
          out.classList.remove('hidden');
          const parts = !item ? [] : item.type === 'multi' ? item.parts.map(p => ({ label: p.label, whole: !!p.whole })) : item.url ? [{ label: '', whole: false }] : [];
          if (!parts.length) {
            out.innerHTML = `<div class="rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs text-slate-600">이 대학의 2026학년도 문제를 아직 준비하지 못했어요.</div>`;
            return;
          }
          const viewer = (i) => `<div class="pdfjs-inline-viewer rounded-xl border border-slate-200 bg-slate-100 overflow-hidden" data-proxy-url="/api/pub-exam-pdf?u=${encodeURIComponent(uKey)}&p=${i}" ${parts[i].whole ? '' : 'data-only="questions"'}>
                <div class="px-3 py-2 bg-white border-b border-slate-200 text-xs">
                  <span class="pdfjs-status font-semibold text-slate-600">문제지를 불러오는 중...</span>
                </div>
                <div class="pdfjs-pages p-3 space-y-3 max-h-[600px] overflow-y-auto custom-scrollbar flex flex-col items-center"></div>
              </div>`;
          const tabCls = (on) => `pub-part-btn px-3 h-8 rounded-lg border text-xs font-semibold ${on ? 'border-indigo-600 bg-indigo-600 text-white' : 'border-slate-300 bg-white text-slate-700'}`;
          const tabs = parts.length > 1 ? `<div class="pub-part-tabs flex flex-wrap gap-1.5">${parts.map((p, i) => `<button type="button" data-part="${i}" class="${tabCls(i === 0)}">${escapeHtml(p.label)}</button>`).join('')}</div>` : '';
          out.innerHTML = `
            <div class="rounded-2xl border border-indigo-200 bg-indigo-50/30 p-4 space-y-3">
              <div>
                <h4 class="text-sm font-bold text-slate-900">2026학년도 ${escapeHtml(univ.name)} 논술 문제·제시문</h4>
                <p class="text-[11px] text-slate-500 mt-0.5">${parts[0].whole ? '시험 문제지예요.' : '문제·제시문만 보여 드려요.'}</p>
              </div>
              ${tabs}
              <div class="pub-part-slot">${viewer(0)}</div>
            </div>`;
          const tabBox = out.querySelector('.pub-part-tabs');
          if (tabBox) tabBox.addEventListener('click', (ev) => {
            const tb = ev.target.closest('[data-part]');
            if (!tb) return;
            tabBox.querySelectorAll('[data-part]').forEach(x => { x.className = tabCls(x === tb); });
            out.querySelector('.pub-part-slot').innerHTML = viewer(Number(tb.dataset.part));
            mountPdfJsViewers();
          });
          mountPdfJsViewers();
        });
      }



      // Past Exams (12 Universities: 연고서성한중경외건동홍숙, 서울시립대 인문논술 미실시 제외)
      const PRESET_EXAM_PDFS = {
        'korea_2026': { type: 'report', url: 'https://cdn013.negagea.net/dgsmidc/omr/seoul/web/univ_info2026/%EA%B3%A0%EB%A0%A4%EB%8C%80%ED%95%99%EA%B5%90/%EA%B3%A0%EB%A0%A4%EB%8C%80%ED%95%99%EA%B5%90_2026%ED%95%99%EB%85%84%EB%8F%84_%EC%84%A0%ED%96%89%ED%95%99%EC%8A%B5%EC%98%81%ED%96%A5%ED%8F%89%EA%B0%80.pdf' },
        'korea_2025': { type: 'report', url: 'https://cdn013.negagea.net/dgsmidc/omr/seoul/web/univ_info2025/%EA%B3%A0%EB%A0%A4%EB%8C%80%ED%95%99%EA%B5%90/%EA%B3%A0%EB%A0%A4%EB%8C%80%ED%95%99%EA%B5%90_2025%ED%95%99%EB%85%84%EB%8F%84_%EC%84%A0%ED%96%89%ED%95%99%EC%8A%B5%EC%98%81%ED%96%A5%ED%8F%89%EA%B0%80.pdf' },
        'korea_2024': { type: 'mock', title: '2024년 고려대학교 모의논술 출제의도 및 문항해설 (인문계)', url: 'https://bonbonmath.com/wp-content/uploads/2024%EB%85%84-%EA%B3%A0%EB%A0%A4%EB%8C%80-%EB%AA%A8%EC%9D%98%EB%85%BC%EC%88%A0.pdf' },
        'korea_2023': { type: 'none_mock' },
        'korea_2022': { type: 'none' },
        'korea_2021': { type: 'none' },
        'korea_2020': { type: 'none' },
        'korea_2019': { type: 'none' },
        'sogang_2026': { type: 'report', url: 'https://cdn013.negagea.net/dgsmidc/omr/seoul/web/univ_info2026/%EC%84%9C%EA%B0%95%EB%8C%80%ED%95%99%EA%B5%90/%EC%84%9C%EA%B0%95%EB%8C%80%ED%95%99%EA%B5%90_2026%ED%95%99%EB%85%84%EB%8F%84_%EC%84%A0%ED%96%89%ED%95%99%EC%8A%B5%EC%98%81%ED%96%A5%ED%8F%89%EA%B0%80.pdf' },
        'sogang_2025': { type: 'report', url: 'https://cdn013.negagea.net/dgsmidc/omr/seoul/web/univ_info2025/%EC%84%9C%EA%B0%95%EB%8C%80%ED%95%99%EA%B5%90/%EC%84%9C%EA%B0%95%EB%8C%80%ED%95%99%EA%B5%90_2025%ED%95%99%EB%85%84%EB%8F%84_%EC%84%A0%ED%96%89%ED%95%99%EC%8A%B5%EC%98%81%ED%96%A5%ED%8F%89%EA%B0%80.pdf' },
        'sogang_2024': { type: 'report', url: 'https://admission.sogang.ac.kr/upload/BBS0004/20240326195201V32YDM.PDF' },
        'sogang_2023': { type: 'report', url: 'https://bonbonmath.com/wp-content/uploads/2023-%EC%84%9C%EA%B0%95%EB%8C%80-%EC%84%A0%ED%96%89%ED%95%99%EC%8A%B5-%EC%98%81%ED%96%A5%ED%8F%89%EA%B0%80-%EC%9E%90%EC%B2%B4%ED%8F%89%EA%B0%80%EB%B3%B4%EA%B3%A0%EC%84%9C.pdf' },
        'sogang_2022': { type: 'report', url: 'https://admission.sogang.ac.kr/common/downLoad.asp?strFileName=2022_%B4%EB%C0%D4%C0%FC%C7%FC%BC%B1%C7%E0%C7%D0%BD%C0%BF%B5%C7%E2%C6%F2%B0%A1%B0%E1%B0%FA%BA%B8%B0%ED%BC%AD.pdf&strRealFileName=/upload/BBS0004/20220330163513READN6.PDF' },
        'skku_2026': { type: 'report', url: 'https://cdn013.negagea.net/dgsmidc/omr/seoul/web/univ_info2026/%EC%84%B1%EA%B7%A0%EA%B4%80%EB%8C%80%ED%95%99%EA%B5%90/%EC%84%B1%EA%B7%A0%EA%B4%80%EB%8C%80%ED%95%99%EA%B5%90_2026%ED%95%99%EB%85%84%EB%8F%84_%EC%84%A0%ED%96%89%ED%95%99%EC%8A%B5%EC%98%81%ED%96%A5%ED%8F%89%EA%B0%80.pdf' },
        'skku_2025': { type: 'report', url: 'https://cdn013.negagea.net/dgsmidc/omr/seoul/web/univ_info2025/%EC%84%B1%EA%B7%A0%EA%B4%80%EB%8C%80%ED%95%99%EA%B5%90/%EC%84%B1%EA%B7%A0%EA%B4%80%EB%8C%80%ED%95%99%EA%B5%90_2025%ED%95%99%EB%85%84%EB%8F%84_%EC%84%A0%ED%96%89%ED%95%99%EC%8A%B5%EC%98%81%ED%96%A5%ED%8F%89%EA%B0%80.pdf' },
        'skku_2023': { type: 'report', url: 'https://bonbonmath.com/wp-content/uploads/2023-%EC%84%B1%EA%B7%A0%EA%B4%80%EB%8C%80-%EC%84%A0%ED%96%89%ED%95%99%EC%8A%B5-%EC%98%81%ED%96%A5%ED%8F%89%EA%B0%80-%EB%B3%B4%EA%B3%A0%EC%84%9C.pdf' },
        'skku_2022': { type: 'report', url: 'https://school.busanedu.net/upload/bbs/files/2022/hgschl/gaya-h/ntt/1019168/04/9654a00a7809575f569fd4f751f8c43e.pdf' },
        'skku_2020': { type: 'report', url: 'https://www.myingang.com/upload/board/20_%EC%84%B1%EA%B7%A0%EA%B4%80%EB%8C%80_%EA%B8%B0%EC%B6%9C.pdf' },
        'hanyang_2026': { type: 'report', url: 'https://cdn013.negagea.net/dgsmidc/omr/seoul/web/univ_info2026/%ED%95%9C%EC%96%91%EB%8C%80%ED%95%99%EA%B5%90/%ED%95%9C%EC%96%91%EB%8C%80%ED%95%99%EA%B5%90_2026%ED%95%99%EB%85%84%EB%8F%84_%EC%84%A0%ED%96%89%ED%95%99%EC%8A%B5%EC%98%81%ED%96%A5%ED%8F%89%EA%B0%80.pdf' },
        'hanyang_2025': { type: 'report', url: 'https://cdn013.negagea.net/dgsmidc/omr/seoul/web/univ_info2025/%ED%95%9C%EC%96%91%EB%8C%80%ED%95%99%EA%B5%90/%ED%95%9C%EC%96%91%EB%8C%80%ED%95%99%EA%B5%90_2025%ED%95%99%EB%85%84%EB%8F%84_%EC%84%A0%ED%96%89%ED%95%99%EC%8A%B5%EC%98%81%ED%96%A5%ED%8F%89%EA%B0%80.pdf' },
        'cau_2026': { type: 'report', url: 'https://cdn013.negagea.net/dgsmidc/omr/seoul/web/univ_info2026/%EC%A4%91%EC%95%99%EB%8C%80%ED%95%99%EA%B5%90/%EC%A4%91%EC%95%99%EB%8C%80%ED%95%99%EA%B5%90_2026%ED%95%99%EB%85%84%EB%8F%84_%EC%84%A0%ED%96%89%ED%95%99%EC%8A%B5%EC%98%81%ED%96%A5%ED%8F%89%EA%B0%80.pdf' },
        'cau_2025': { type: 'report', url: 'https://cdn013.negagea.net/dgsmidc/omr/seoul/web/univ_info2025/%EC%A4%91%EC%95%99%EB%8C%80%ED%95%99%EA%B5%90/%EC%A4%91%EC%95%99%EB%8C%80%ED%95%99%EA%B5%90_2025%ED%95%99%EB%85%84%EB%8F%84_%EC%84%A0%ED%96%89%ED%95%99%EC%8A%B5%EC%98%81%ED%96%A5%ED%8F%89%EA%B0%80.pdf' },
        'cau_2023': { type: 'report', url: 'https://bonbonmath.com/wp-content/uploads/2023%ED%95%99%EB%85%84%EB%8F%84-2022%EB%85%84-%EC%A4%91%EC%95%99%EB%8C%80-%EB%85%BC%EC%88%A0-%EA%B8%B0%EC%B6%9C-%ED%95%B4%EC%84%A4.pdf' },
        'khu_2026': { type: 'report', url: 'https://kr.object.gov-ncloudstorage.com/khuiphakstorage/upload/20260429040751528_2026%ED%95%99%EB%85%84%EB%8F%84%20%EA%B2%BD%ED%9D%AC%EB%8C%80%ED%95%99%EA%B5%90%20%EB%85%BC%EC%88%A0%EA%B3%A0%EC%82%AC%20%EA%B8%B0%EC%B6%9C%EB%AC%B8%EC%A0%9C%EC%A7%91_%EC%9D%B8%EC%87%84%EC%9A%A9_fv.pdf' },
        'khu_2025': { type: 'report', url: 'https://cdn013.negagea.net/dgsmidc/omr/seoul/web/univ_info2025/%EA%B2%BD%ED%9D%AC%EB%8C%80%ED%95%99%EA%B5%90/%EA%B2%BD%ED%9D%AC%EB%8C%80%ED%95%99%EA%B5%90_2025%ED%95%99%EB%85%84%EB%8F%84_%EC%84%A0%ED%96%89%ED%95%99%EC%8A%B5%EC%98%81%ED%96%A5%ED%8F%89%EA%B0%80.pdf' },
        'khu_2022': { type: 'report', url: 'https://school.busanedu.net/upload/bbs/files/2022/hgschl/gaya-h/ntt/1019168/04/0015858dcbbf4df1cf2e28dbd6307c57.pdf' },
        'hufs_2026': { type: 'report', url: 'https://cdn013.negagea.net/dgsmidc/omr/seoul/web/univ_info2026/%ED%95%9C%EA%B5%AD%EC%99%B8%EA%B5%AD%EC%96%B4%EB%8C%80%ED%95%99%EA%B5%90/%ED%95%9C%EA%B5%AD%EC%99%B8%EA%B5%AD%EC%96%B4%EB%8C%80%ED%95%99%EA%B5%90_2026%ED%95%99%EB%85%84%EB%8F%84_%EC%84%A0%ED%96%89%ED%95%99%EC%8A%B5%EC%98%81%ED%96%A5%ED%8F%89%EA%B0%80.pdf' },
        'hufs_2025': { type: 'report', url: 'https://cdn013.negagea.net/dgsmidc/omr/seoul/web/univ_info2025/%ED%95%9C%EA%B5%AD%EC%99%B8%EA%B5%AD%EC%96%B4%EB%8C%80%ED%95%99%EA%B5%90/%ED%95%9C%EA%B5%AD%EC%99%B8%EA%B5%AD%EC%96%B4%EB%8C%80%ED%95%99%EA%B5%90_2025%ED%95%99%EB%85%84%EB%8F%84_%EC%84%A0%ED%96%89%ED%95%99%EC%8A%B5%EC%98%81%ED%96%A5%ED%8F%89%EA%B0%80.pdf' },
        'hufs_2024': { type: 'report', url: 'https://www.myingang.com/upload/board/24_%ED%95%9C%EA%B5%AD%EC%99%B8%EB%8C%80_%EA%B8%B0%EC%B6%9C.pdf' },
        'konkuk_2026': { type: 'report', url: 'https://admission.konkuk.ac.kr/bbs/admission/6282/1216633/download.do' },
        'konkuk_2025': { type: 'report', url: 'https://www.konkuk.ac.kr/bbs/admission/6282/1216575/download.do' },
        'konkuk_2023': { type: 'report', url: 'https://admission.konkuk.ac.kr/bbs/admission/6287/1216429/download.do', note: '2023학년도 건국대학교 인문사회계Ⅰ 기출문제 PDF입니다.' },
        'konkuk_2021': { type: 'report', url: 'https://www.myingang.com/upload/board/21_%EA%B1%B4%EA%B5%AD%EB%8C%80_%EA%B8%B0%EC%B6%9C.pdf' },
        'dongguk_2026': { type: 'report', url: 'https://ipsi.dongguk.edu/upload/file/20260325134150YJEL7X.PDF' },
        'hongik_2026': { type: 'report', url: 'https://cdn013.negagea.net/dgsmidc/omr/seoul/web/univ_info2026/%ED%99%8D%EC%9D%B5%EB%8C%80%ED%95%99%EA%B5%90%28%EC%84%B8%EC%A2%85%29/%ED%99%8D%EC%9D%B5%EB%8C%80%ED%95%99%EA%B5%90%28%EC%84%B8%EC%A2%85%29_2026%ED%95%99%EB%85%84%EB%8F%84_%EC%84%A0%ED%96%89%ED%95%99%EC%8A%B5%EC%98%81%ED%96%A5%ED%8F%89%EA%B0%80.pdf', note: '2026학년도 홍익대(세종) 선행학습 영향평가 보고서(인문·자연 논술 포함)입니다.' },
        'hongik_2024': { type: 'report', url: 'https://bonbonmath.com/wp-content/uploads/2024%ED%95%99%EB%85%84%EB%8F%84-2023%EB%85%84-%ED%99%8D%EC%9D%B5%EB%8C%80-%EC%84%9C%EC%9A%B8-%EB%85%BC%EC%88%A0-%EA%B8%B0%EC%B6%9C.pdf', note: '2024학년도 홍익대 서울 논술 기출(인문계열 포함) PDF입니다.' },
        'hongik_2022': { type: 'report', url: 'https://bonbonmath.com/wp-content/uploads/2022%ED%95%99%EB%85%84%EB%8F%84-2021%EB%85%84-%ED%99%8D%EC%9D%B5%EB%8C%80-%EC%84%9C%EC%9A%B8-%EB%85%BC%EC%88%A0-%EA%B8%B0%EC%B6%9C.pdf', note: '2022학년도 홍익대 서울 논술 기출(인문계열 포함) PDF입니다.' },
        'hongik_2020': { type: 'report', url: 'https://www.myingang.com/upload/board/20_%ED%99%8D%EC%9D%B5%EB%8C%80_%EA%B8%B0%EC%B6%9C.pdf' },
        'dongguk_2025': { type: 'report', url: 'https://ipsi.dongguk.edu/upload/file/20250328091635XM8SXU.PDF' },
        'dongguk_2024': { type: 'report', url: 'https://ipsi.dongguk.edu/common/downLoad.asp?strFileName=2024%C7%D0%B3%E2%B5%B5%20%B5%BF%B1%B9%B4%EB%C7%D1%B1%B3%20%BC%B1%C7%E0%C7%D0%BD%C0%20%BF%B5%C7%E2%C6%F2%B0%A1%20%C0%DA%C3%BC%C6%F2%B0%A1%20%BA%B8%B0%ED%BC%AD.pdf&strRealFileName=/upload/file/202403280942347MTAH2.PDF' },
        'dongguk_2022': { type: 'report', url: 'https://ipsi.dongguk.edu/common/downLoad.asp?strFileName=2022%C7%D0%B3%E2%B5%B5%20%B5%BF%B1%B9%B4%EB%C7%D1%B1%B3%20%BC%B1%C7%E0%C7%D0%BD%C0%20%BF%B5%C7%E2%C6%F2%B0%A1%20%C0%DA%C3%BC%C6%F2%B0%A1%20%BA%B8%B0%ED%BC%AD.pdf&strRealFileName=/upload/file/20220329153150S77ZW4.PDF' },
        'sookmyung_2026': { type: 'report', url: 'https://cdn013.negagea.net/dgsmidc/omr/seoul/web/univ_info2026/%EC%88%99%EB%AA%85%EC%97%AC%EC%9E%90%EB%8C%80%ED%95%99%EA%B5%90/%EC%88%99%EB%AA%85%EC%97%AC%EC%9E%90%EB%8C%80%ED%95%99%EA%B5%90_2026%ED%95%99%EB%85%84%EB%8F%84_%EC%84%A0%ED%96%89%ED%95%99%EC%8A%B5%EC%98%81%ED%96%A5%ED%8F%89%EA%B0%80.pdf' },
        'sookmyung_2025': { type: 'report', url: 'https://cdn013.negagea.net/dgsmidc/omr/seoul/web/univ_info2025/%EC%88%99%EB%AA%85%EC%97%AC%EC%9E%90%EB%8C%80%ED%95%99%EA%B5%90/%EC%88%99%EB%AA%85%EC%97%AC%EC%9E%90%EB%8C%80%ED%95%99%EA%B5%90_2025%ED%95%99%EB%85%84%EB%8F%84_%EC%84%A0%ED%96%89%ED%95%99%EC%8A%B5%EC%98%81%ED%96%A5%ED%8F%89%EA%B0%80.pdf' },
        'sookmyung_2024': { type: 'report', url: 'https://www.myingang.com/upload/board/24_%EC%88%99%EB%AA%85%EC%97%AC%EB%8C%80_%EA%B8%B0%EC%B6%9C.pdf' },
        'sookmyung_2022': { type: 'report', url: 'https://school.busanedu.net/upload/bbs/files/2022/hgschl/gaya-h/ntt/1019168/04/455d1b09d0e75e8c5fa71ab83bfb614a.pdf' },
        // v217: 서버 PDF 찾기로 실제 열리는 것을 확인한 주소(2026-12-27)
        'sogang_2019': { type: 'multi', src: 'kicegg', note: '2019학년도 실제 기출은 공개된 곳이 없어, 대학이 낸 인문계 모의논술 문제지(기출해체분석기 공개 자료)입니다.', parts: [{ label: '1차 인문사회', url: 'https://kicegg.com/files/essay-v24/ls_1558_1.pdf?name=2019%ED%95%99%EB%85%84%EB%8F%84%20%EC%84%9C%EA%B0%95%EB%8C%80%ED%95%99%EA%B5%90%20%EB%AA%A8%EC%9D%98%EB%85%BC%EC%88%A0%201%EC%B0%A8%20%EC%9D%B8%EB%AC%B8%EC%82%AC%ED%9A%8C%20%EB%AC%B8%EC%A0%9C%C2%B7%ED%95%B4%EC%84%A4.pdf' }, { label: '1차 경제경영', url: 'https://kicegg.com/files/essay-v24/ls_1558_0.pdf?name=2019%ED%95%99%EB%85%84%EB%8F%84%20%EC%84%9C%EA%B0%95%EB%8C%80%ED%95%99%EA%B5%90%20%EB%AA%A8%EC%9D%98%EB%85%BC%EC%88%A0%201%EC%B0%A8%20%EA%B2%BD%EC%A0%9C%EA%B2%BD%EC%98%81%20%EB%AC%B8%EC%A0%9C%C2%B7%ED%95%B4%EC%84%A4.pdf' }, { label: '2차 인문사회', url: 'https://kicegg.com/files/essay-v24/ls_1558_4.pdf?name=2019%ED%95%99%EB%85%84%EB%8F%84%20%EC%84%9C%EA%B0%95%EB%8C%80%ED%95%99%EA%B5%90%20%EB%AA%A8%EC%9D%98%EB%85%BC%EC%88%A0%202%EC%B0%A8%20%EC%9D%B8%EB%AC%B8%EC%82%AC%ED%9A%8C%20%EB%AC%B8%EC%A0%9C%C2%B7%ED%95%B4%EC%84%A4.pdf' }, { label: '2차 경제경영', url: 'https://kicegg.com/files/essay-v24/ls_1558_3.pdf?name=2019%ED%95%99%EB%85%84%EB%8F%84%20%EC%84%9C%EA%B0%95%EB%8C%80%ED%95%99%EA%B5%90%20%EB%AA%A8%EC%9D%98%EB%85%BC%EC%88%A0%202%EC%B0%A8%20%EA%B2%BD%EC%A0%9C%EA%B2%BD%EC%98%81%20%EB%AC%B8%EC%A0%9C%C2%B7%ED%95%B4%EC%84%A4.pdf' }] },
        'sogang_2020': { type: 'report', url: 'https://www.myingang.com/upload/board/20_%EC%84%9C%EA%B0%95%EB%8C%80_%EA%B8%B0%EC%B6%9C.pdf' },
        'sogang_2021': { type: 'report', url: 'https://www.myingang.com/upload/board/21_%EC%84%9C%EA%B0%95%EB%8C%80_%EA%B8%B0%EC%B6%9C.pdf' },
        'skku_2021': { type: 'report', url: 'https://www.myingang.com/upload/board/21_%EC%84%B1%EA%B7%A0%EA%B4%80%EB%8C%80_%EA%B8%B0%EC%B6%9C.pdf' },
        'skku_2024': { type: 'report', url: 'https://www.myingang.com/upload/board/24_%EC%84%B1%EA%B7%A0%EA%B4%80%EB%8C%80_%EA%B8%B0%EC%B6%9C.pdf' },
        'hanyang_2024': { type: 'report', url: 'https://www.myingang.com/upload/board/24_%ED%95%9C%EC%96%91%EB%8C%80_%EA%B8%B0%EC%B6%9C.pdf' },
        'cau_2024': { type: 'report', url: 'https://www.myingang.com/upload/board/24_%EC%A4%91%EC%95%99%EB%8C%80_%EA%B8%B0%EC%B6%9C.pdf' },
        'khu_2024': { type: 'report', url: 'https://www.myingang.com/upload/board/24_%EA%B2%BD%ED%9D%AC%EB%8C%80_%EA%B8%B0%EC%B6%9C.pdf' },
        'konkuk_2019': { type: 'multi', src: 'kicegg', note: '2019학년도 실제 인문 기출은 공개된 곳이 없어, 대학이 낸 모의논술 문제지(기출해체분석기 공개 자료)입니다.', parts: [{ label: '실제 기출', url: 'https://drive.google.com/uc?export=download&id=1cmYFVYK-3gNDNFIRvluWX4OQl-bORIs7', note: '건국대가 낸 2019학년도 선행학습 영향평가 보고서(입시 자료 게시판 iPGA에 올라온 파일)에서 인문 문제만 골라 보여 드려요. 다른 버튼은 모의논술이에요.' }, { label: '인문사회계Ⅰ', url: 'https://kicegg.com/files/essay-v3/es7_konkuk_023.pdf?name=2019%ED%95%99%EB%85%84%EB%8F%84%20%EA%B1%B4%EA%B5%AD%EB%8C%80%ED%95%99%EA%B5%90%20%EB%AA%A8%EC%9D%98%EB%85%BC%EC%88%A0%20%EC%82%AC%ED%9A%8C%EA%B3%84%EC%97%B4%201%EB%B2%88%20%EB%AC%B8%EC%A0%9C.pdf', whole: true }, { label: '인문사회계Ⅱ', url: 'https://kicegg.com/files/essay-v3/es7_konkuk_025.pdf?name=2019%ED%95%99%EB%85%84%EB%8F%84%20%EA%B1%B4%EA%B5%AD%EB%8C%80%ED%95%99%EA%B5%90%20%EB%AA%A8%EC%9D%98%EB%85%BC%EC%88%A0%20%EC%82%AC%ED%9A%8C%EA%B3%84%EC%97%B4%202%EB%B2%88%20%EB%AC%B8%EC%A0%9C.pdf', whole: true }] },
        'konkuk_2020': { type: 'report', url: 'https://www.myingang.com/upload/board/20_%EA%B1%B4%EA%B5%AD%EB%8C%80_%EA%B8%B0%EC%B6%9C.pdf' },
        'konkuk_2022': { type: 'report', url: 'https://www.myingang.com/upload/board/22_%EA%B1%B4%EA%B5%AD%EB%8C%80_%EA%B8%B0%EC%B6%9C.pdf' },
        'konkuk_2024': { type: 'report', url: 'https://www.myingang.com/upload/board/24_%EA%B1%B4%EA%B5%AD%EB%8C%80_%EA%B8%B0%EC%B6%9C.pdf' },
        'hongik_2019': { type: 'report', url: 'https://www.myingang.com/upload/board/19_%ED%99%8D%EC%9D%B5%EB%8C%80_%EA%B8%B0%EC%B6%9C.pdf' },
        'hongik_2021': { type: 'report', url: 'https://www.myingang.com/upload/board/21_%ED%99%8D%EC%9D%B5%EB%8C%80_%EA%B8%B0%EC%B6%9C.pdf' },
        'hongik_2023': { type: 'report', url: 'https://www.myingang.com/upload/board/23_%ED%99%8D%EC%9D%B5%EB%8C%80_%EA%B8%B0%EC%B6%9C.pdf' },
        // v231: 빈 곳·모의로 대신하던 곳을 공개 기출 모음(기출해체분석기 kicegg.com)의 실제 시험 문제지로 채움(사용자 요청 2026-12-27 "호랭이닷컴 이런 곳 찾아서라도 어떻게든 부족한 부분 다 채워넣어")
        'yonsei_2026': { type: 'multi', src: 'kicegg', parts: [{ label: '인문계', url: 'https://kicegg.com/files/essay-v8/ys_2026_ann_inmun_q.pdf?name=2026%ED%95%99%EB%85%84%EB%8F%84%20%EC%97%B0%EC%84%B8%EB%8C%80%ED%95%99%EA%B5%90%20%EB%85%BC%EC%88%A0%20%EC%9D%B8%EB%AC%B8%EA%B3%84%20%EB%AC%B8%EC%A0%9C.pdf', whole: true }] },
        'yonsei_2025': { type: 'multi', src: 'kicegg', parts: [{ label: '인문계', url: 'https://kicegg.com/files/essay-v1/es_yonsei_061.pdf?name=2025%ED%95%99%EB%85%84%EB%8F%84%20%EC%97%B0%EC%84%B8%EB%8C%80%ED%95%99%EA%B5%90%20%EB%85%BC%EC%88%A0%20%EC%9D%B8%EB%AC%B8%EA%B3%84%20%EB%AC%B8%EC%A0%9C.pdf', whole: true }] },
        'yonsei_2023': { type: 'multi', src: 'kicegg', parts: [{ label: '인문계', url: 'https://kicegg.com/files/essay-v1/es_yonsei_035.pdf?name=2023%ED%95%99%EB%85%84%EB%8F%84%20%EC%97%B0%EC%84%B8%EB%8C%80%ED%95%99%EA%B5%90%20%EB%85%BC%EC%88%A0%20%EC%9D%B8%EB%AC%B8%EA%B3%84%20%EB%AC%B8%EC%A0%9C.pdf', whole: true }] },
        'yonsei_2022': { type: 'multi', src: 'kicegg', parts: [{ label: '인문계', url: 'https://kicegg.com/files/essay-v1/es_yonsei_023.pdf?name=2022%ED%95%99%EB%85%84%EB%8F%84%20%EC%97%B0%EC%84%B8%EB%8C%80%ED%95%99%EA%B5%90%20%EB%85%BC%EC%88%A0%20%EC%9D%B8%EB%AC%B8%EA%B3%84%20%EB%AC%B8%EC%A0%9C.pdf', whole: true }] },
        'yonsei_2021': { type: 'multi', src: 'kicegg', parts: [{ label: '인문·사회계 오전', url: 'https://kicegg.com/files/essay-v23/ys_2021_ann_in1_q.pdf?name=2021%ED%95%99%EB%85%84%EB%8F%84%20%EC%97%B0%EC%84%B8%EB%8C%80%ED%95%99%EA%B5%90%20%EB%85%BC%EC%88%A0%20%EC%9D%B8%EB%AC%B8%C2%B7%EC%82%AC%ED%9A%8C%EA%B3%84%20%EC%98%A4%EC%A0%84%20%EB%AC%B8%EC%A0%9C.pdf', whole: true }, { label: '인문·사회계 오후', url: 'https://kicegg.com/files/essay-v23/ys_2021_ann_in2_q.pdf?name=2021%ED%95%99%EB%85%84%EB%8F%84%20%EC%97%B0%EC%84%B8%EB%8C%80%ED%95%99%EA%B5%90%20%EB%85%BC%EC%88%A0%20%EC%9D%B8%EB%AC%B8%C2%B7%EC%82%AC%ED%9A%8C%EA%B3%84%20%EC%98%A4%ED%9B%84%20%EB%AC%B8%EC%A0%9C.pdf', whole: true }] },
        'yonsei_2020': { type: 'multi', src: 'kicegg', parts: [{ label: '인문계', url: 'https://kicegg.com/files/essay-v4/es7_yonsei_048.pdf?name=2020%ED%95%99%EB%85%84%EB%8F%84%20%EC%97%B0%EC%84%B8%EB%8C%80%ED%95%99%EA%B5%90%20%EB%85%BC%EC%88%A0%20%EC%9D%B8%EB%AC%B8%EA%B3%84%20%EB%AC%B8%EC%A0%9C.pdf', whole: true }, { label: '사회계', url: 'https://kicegg.com/files/essay-v4/es7_yonsei_046.pdf?name=2020%ED%95%99%EB%85%84%EB%8F%84%20%EC%97%B0%EC%84%B8%EB%8C%80%ED%95%99%EA%B5%90%20%EB%85%BC%EC%88%A0%20%EC%82%AC%ED%9A%8C%EA%B3%84%20%EB%AC%B8%EC%A0%9C.pdf', whole: true }] },
        'yonsei_2019': { type: 'multi', src: 'kicegg', parts: [{ label: '인문계', url: 'https://kicegg.com/files/essay-v4/es7_yonsei_038.pdf?name=2019%ED%95%99%EB%85%84%EB%8F%84%20%EC%97%B0%EC%84%B8%EB%8C%80%ED%95%99%EA%B5%90%20%EB%85%BC%EC%88%A0%20%EC%9D%B8%EB%AC%B8%EA%B3%84%20%EB%AC%B8%EC%A0%9C.pdf', whole: true }, { label: '사회계', url: 'https://kicegg.com/files/essay-v4/es7_yonsei_036.pdf?name=2019%ED%95%99%EB%85%84%EB%8F%84%20%EC%97%B0%EC%84%B8%EB%8C%80%ED%95%99%EA%B5%90%20%EB%85%BC%EC%88%A0%20%EC%82%AC%ED%9A%8C%EA%B3%84%20%EB%AC%B8%EC%A0%9C.pdf', whole: true }] },
        'hufs_2023': { type: 'multi', src: 'kicegg', parts: [{ label: '인문계열', url: 'https://kicegg.com/files/essay-v1/es_hufs_017.pdf?name=2023%ED%95%99%EB%85%84%EB%8F%84%20%ED%95%9C%EA%B5%AD%EC%99%B8%EA%B5%AD%EC%96%B4%EB%8C%80%ED%95%99%EA%B5%90%20%EB%85%BC%EC%88%A0%20%EC%9D%B8%EB%AC%B8%EA%B3%84%EC%97%B4%20%EB%AC%B8%EC%A0%9C%C2%B7%ED%95%B4%EC%84%A4.pdf' }, { label: '인문계열 3번', url: 'https://kicegg.com/files/essay-v1/es_hufs_016.pdf?name=2023%ED%95%99%EB%85%84%EB%8F%84%20%ED%95%9C%EA%B5%AD%EC%99%B8%EA%B5%AD%EC%96%B4%EB%8C%80%ED%95%99%EA%B5%90%20%EB%85%BC%EC%88%A0%20%EC%9D%B8%EB%AC%B8%EA%B3%84%EC%97%B4%203%EB%B2%88%20%EB%AC%B8%EC%A0%9C%C2%B7%ED%95%B4%EC%84%A4.pdf' }, { label: '사회계열 1번', url: 'https://kicegg.com/files/essay-v1/es_hufs_014.pdf?name=2023%ED%95%99%EB%85%84%EB%8F%84%20%ED%95%9C%EA%B5%AD%EC%99%B8%EA%B5%AD%EC%96%B4%EB%8C%80%ED%95%99%EA%B5%90%20%EB%85%BC%EC%88%A0%20%EC%82%AC%ED%9A%8C%EA%B3%84%EC%97%B4%201%EB%B2%88%20%EB%AC%B8%EC%A0%9C%C2%B7%ED%95%B4%EC%84%A4.pdf' }, { label: '사회계열 2번', url: 'https://kicegg.com/files/essay-v1/es_hufs_015.pdf?name=2023%ED%95%99%EB%85%84%EB%8F%84%20%ED%95%9C%EA%B5%AD%EC%99%B8%EA%B5%AD%EC%96%B4%EB%8C%80%ED%95%99%EA%B5%90%20%EB%85%BC%EC%88%A0%20%EC%82%AC%ED%9A%8C%EA%B3%84%EC%97%B4%202%EB%B2%88%20%EB%AC%B8%EC%A0%9C%C2%B7%ED%95%B4%EC%84%A4.pdf' }] },
        'dongguk_2020': { type: 'multi', src: 'kicegg', parts: [{ label: '인문계열 1번', url: 'https://kicegg.com/files/essay-v1/es_dongguk_001.pdf?name=2020%ED%95%99%EB%85%84%EB%8F%84%20%EB%8F%99%EA%B5%AD%EB%8C%80%ED%95%99%EA%B5%90%20%EB%85%BC%EC%88%A0%20%EC%9D%B8%EB%AC%B8%EA%B3%84%EC%97%B4%201%EB%B2%88%20%EB%AC%B8%EC%A0%9C%C2%B7%ED%95%B4%EC%84%A4.pdf' }, { label: '인문계열 2번', url: 'https://kicegg.com/files/essay-v1/es_dongguk_002.pdf?name=2020%ED%95%99%EB%85%84%EB%8F%84%20%EB%8F%99%EA%B5%AD%EB%8C%80%ED%95%99%EA%B5%90%20%EB%85%BC%EC%88%A0%20%EC%9D%B8%EB%AC%B8%EA%B3%84%EC%97%B4%202%EB%B2%88%20%EB%AC%B8%EC%A0%9C%C2%B7%ED%95%B4%EC%84%A4.pdf' }] },
        'dongguk_2021': { type: 'multi', src: 'kicegg', parts: [{ label: '인문계열 1번', url: 'https://kicegg.com/files/essay-v1/es_dongguk_008.pdf?name=2021%ED%95%99%EB%85%84%EB%8F%84%20%EB%8F%99%EA%B5%AD%EB%8C%80%ED%95%99%EA%B5%90%20%EB%85%BC%EC%88%A0%20%EC%9D%B8%EB%AC%B8%EA%B3%84%EC%97%B4%201%EB%B2%88%20%EB%AC%B8%EC%A0%9C%C2%B7%ED%95%B4%EC%84%A4.pdf' }, { label: '인문계열 2번', url: 'https://kicegg.com/files/essay-v1/es_dongguk_009.pdf?name=2021%ED%95%99%EB%85%84%EB%8F%84%20%EB%8F%99%EA%B5%AD%EB%8C%80%ED%95%99%EA%B5%90%20%EB%85%BC%EC%88%A0%20%EC%9D%B8%EB%AC%B8%EA%B3%84%EC%97%B4%202%EB%B2%88%20%EB%AC%B8%EC%A0%9C%C2%B7%ED%95%B4%EC%84%A4.pdf' }] },
        'dongguk_2023': { type: 'multi', src: 'kicegg', parts: [{ label: '인문계열 1번', url: 'https://kicegg.com/files/essay-v1/es_dongguk_022.pdf?name=2023%ED%95%99%EB%85%84%EB%8F%84%20%EB%8F%99%EA%B5%AD%EB%8C%80%ED%95%99%EA%B5%90%20%EB%85%BC%EC%88%A0%20%EC%9D%B8%EB%AC%B8%EA%B3%84%EC%97%B4%201%EB%B2%88%20%EB%AC%B8%EC%A0%9C%C2%B7%ED%95%B4%EC%84%A4.pdf' }, { label: '인문계열 2번', url: 'https://kicegg.com/files/essay-v1/es_dongguk_023.pdf?name=2023%ED%95%99%EB%85%84%EB%8F%84%20%EB%8F%99%EA%B5%AD%EB%8C%80%ED%95%99%EA%B5%90%20%EB%85%BC%EC%88%A0%20%EC%9D%B8%EB%AC%B8%EA%B3%84%EC%97%B4%202%EB%B2%88%20%EB%AC%B8%EC%A0%9C%C2%B7%ED%95%B4%EC%84%A4.pdf' }] },
        'hanyang_2023': { type: 'multi', src: 'kicegg', parts: [{ label: '인문계열 오후1', url: 'https://kicegg.com/files/essay-v1/es_hanyang_063.pdf?name=2023%ED%95%99%EB%85%84%EB%8F%84%20%ED%95%9C%EC%96%91%EB%8C%80%ED%95%99%EA%B5%90%20%EB%85%BC%EC%88%A0%20%EC%9D%B8%EB%AC%B8%EA%B3%84%EC%97%B4%28%EC%98%A4%ED%9B%841%29%20%EB%AC%B8%EC%A0%9C.pdf', whole: true }, { label: '인문계열 오후2', url: 'https://kicegg.com/files/essay-v1/es_hanyang_066.pdf?name=2023%ED%95%99%EB%85%84%EB%8F%84%20%ED%95%9C%EC%96%91%EB%8C%80%ED%95%99%EA%B5%90%20%EB%85%BC%EC%88%A0%20%EC%9D%B8%EB%AC%B8%EA%B3%84%EC%97%B4%28%EC%98%A4%ED%9B%842%29%20%EB%AC%B8%EC%A0%9C.pdf', whole: true }, { label: '상경계열', url: 'https://kicegg.com/files/essay-v1/es_hanyang_059.pdf?name=2023%ED%95%99%EB%85%84%EB%8F%84%20%ED%95%9C%EC%96%91%EB%8C%80%ED%95%99%EA%B5%90%20%EB%85%BC%EC%88%A0%20%EC%83%81%EA%B2%BD%EA%B3%84%EC%97%B4%20%EB%AC%B8%EC%A0%9C.pdf', whole: true }] },
        'hanyang_2022': { type: 'multi', src: 'kicegg', parts: [{ label: '인문계열 오후1', url: 'https://kicegg.com/files/essay-v1/es_hanyang_034.pdf?name=2022%ED%95%99%EB%85%84%EB%8F%84%20%ED%95%9C%EC%96%91%EB%8C%80%ED%95%99%EA%B5%90%20%EB%85%BC%EC%88%A0%20%EC%9D%B8%EB%AC%B8%EA%B3%84%EC%97%B4%28%EC%98%A4%ED%9B%841%29%20%EB%AC%B8%EC%A0%9C.pdf', whole: true }, { label: '인문계열 오후2', url: 'https://kicegg.com/files/essay-v1/es_hanyang_037.pdf?name=2022%ED%95%99%EB%85%84%EB%8F%84%20%ED%95%9C%EC%96%91%EB%8C%80%ED%95%99%EA%B5%90%20%EB%85%BC%EC%88%A0%20%EC%9D%B8%EB%AC%B8%EA%B3%84%EC%97%B4%28%EC%98%A4%ED%9B%842%29%20%EB%AC%B8%EC%A0%9C.pdf', whole: true }, { label: '상경계열', url: 'https://kicegg.com/files/essay-v1/es_hanyang_030.pdf?name=2022%ED%95%99%EB%85%84%EB%8F%84%20%ED%95%9C%EC%96%91%EB%8C%80%ED%95%99%EA%B5%90%20%EB%85%BC%EC%88%A0%20%EC%83%81%EA%B2%BD%EA%B3%84%EC%97%B4%20%EB%AC%B8%EC%A0%9C.pdf', whole: true }] },
        'hanyang_2021': { type: 'multi', src: 'kicegg', parts: [{ label: '인문계열 오전', url: 'https://kicegg.com/files/essay-v1/es_hanyang_006.pdf?name=2021%ED%95%99%EB%85%84%EB%8F%84%20%ED%95%9C%EC%96%91%EB%8C%80%ED%95%99%EA%B5%90%20%EB%85%BC%EC%88%A0%20%EC%9D%B8%EB%AC%B8%EA%B3%84%EC%97%B4%28%EC%98%A4%EC%A0%84%29%20%EB%AC%B8%EC%A0%9C.pdf', whole: true }, { label: '인문계열', url: 'https://kicegg.com/files/essay-v1/es_hanyang_009.pdf?name=2021%ED%95%99%EB%85%84%EB%8F%84%20%ED%95%9C%EC%96%91%EB%8C%80%ED%95%99%EA%B5%90%20%EB%85%BC%EC%88%A0%20%EC%9D%B8%EB%AC%B8%EA%B3%84%EC%97%B4%20%EB%AC%B8%EC%A0%9C.pdf', whole: true }, { label: '상경계열', url: 'https://kicegg.com/files/essay-v1/es_hanyang_001.pdf?name=2021%ED%95%99%EB%85%84%EB%8F%84%20%ED%95%9C%EC%96%91%EB%8C%80%ED%95%99%EA%B5%90%20%EB%85%BC%EC%88%A0%20%EC%83%81%EA%B2%BD%EA%B3%84%EC%97%B4%20%EB%AC%B8%EC%A0%9C.pdf', whole: true }] },
        'hanyang_2020': { type: 'multi', src: 'kicegg', parts: [{ label: '인문계열', url: 'https://kicegg.com/files/essay-v3/es7_hanyang_182.pdf?name=2020%ED%95%99%EB%85%84%EB%8F%84%20%ED%95%9C%EC%96%91%EB%8C%80%ED%95%99%EA%B5%90%20%EB%85%BC%EC%88%A0%20%EC%9D%B8%EB%AC%B8%EA%B3%84%EC%97%B4%20%EB%AC%B8%EC%A0%9C.pdf', whole: true }, { label: '상경계열', url: 'https://kicegg.com/files/essay-v3/es7_hanyang_177.pdf?name=2020%ED%95%99%EB%85%84%EB%8F%84%20%ED%95%9C%EC%96%91%EB%8C%80%ED%95%99%EA%B5%90%20%EB%85%BC%EC%88%A0%20%EC%83%81%EA%B2%BD%EA%B3%84%EC%97%B4%20%EB%AC%B8%EC%A0%9C.pdf', whole: true }] },
        'cau_2021': { type: 'multi', src: 'kicegg', parts: [{ label: '인문사회계열①', url: 'https://kicegg.com/files/essay-v1/es_cau_020.pdf?name=2021%ED%95%99%EB%85%84%EB%8F%84%20%EC%A4%91%EC%95%99%EB%8C%80%ED%95%99%EA%B5%90%20%EB%85%BC%EC%88%A0%20%EC%9D%B8%EB%AC%B8%EC%82%AC%ED%9A%8C%EA%B3%84%EC%97%B4%E2%91%A0%20%EB%AC%B8%EC%A0%9C.pdf', whole: true }, { label: '인문사회계열②', url: 'https://kicegg.com/files/essay-v1/es_cau_021.pdf?name=2021%ED%95%99%EB%85%84%EB%8F%84%20%EC%A4%91%EC%95%99%EB%8C%80%ED%95%99%EA%B5%90%20%EB%85%BC%EC%88%A0%20%EC%9D%B8%EB%AC%B8%EC%82%AC%ED%9A%8C%EA%B3%84%EC%97%B4%E2%91%A1%20%EB%AC%B8%EC%A0%9C.pdf', whole: true }, { label: '경영경제계열①', url: 'https://kicegg.com/files/essay-v1/es_cau_022.pdf?name=2021%ED%95%99%EB%85%84%EB%8F%84%20%EC%A4%91%EC%95%99%EB%8C%80%ED%95%99%EA%B5%90%20%EB%85%BC%EC%88%A0%20%EA%B2%BD%EC%98%81%EA%B2%BD%EC%A0%9C%EA%B3%84%EC%97%B4%E2%91%A0%20%EB%AC%B8%EC%A0%9C.pdf', whole: true }, { label: '경영경제계열②', url: 'https://kicegg.com/files/essay-v1/es_cau_023.pdf?name=2021%ED%95%99%EB%85%84%EB%8F%84%20%EC%A4%91%EC%95%99%EB%8C%80%ED%95%99%EA%B5%90%20%EB%85%BC%EC%88%A0%20%EA%B2%BD%EC%98%81%EA%B2%BD%EC%A0%9C%EA%B3%84%EC%97%B4%E2%91%A1%20%EB%AC%B8%EC%A0%9C.pdf', whole: true }] },
        'cau_2020': { type: 'multi', src: 'kicegg', parts: [{ label: '인문사회계열①', url: 'https://kicegg.com/files/essay-v3/es7_cau_055.pdf?name=2020%ED%95%99%EB%85%84%EB%8F%84%20%EC%A4%91%EC%95%99%EB%8C%80%ED%95%99%EA%B5%90%20%EB%85%BC%EC%88%A0%20%EC%9D%B8%EB%AC%B8%EC%82%AC%ED%9A%8C%EA%B3%84%EC%97%B4%E2%91%A0%20%EB%AC%B8%EC%A0%9C.pdf', whole: true }, { label: '인문사회계열②', url: 'https://kicegg.com/files/essay-v3/es7_cau_057.pdf?name=2020%ED%95%99%EB%85%84%EB%8F%84%20%EC%A4%91%EC%95%99%EB%8C%80%ED%95%99%EA%B5%90%20%EB%85%BC%EC%88%A0%20%EC%9D%B8%EB%AC%B8%EC%82%AC%ED%9A%8C%EA%B3%84%EC%97%B4%E2%91%A1%20%EB%AC%B8%EC%A0%9C.pdf', whole: true }, { label: '경영경제계열', url: 'https://kicegg.com/files/essay-v3/es7_cau_052.pdf?name=2020%ED%95%99%EB%85%84%EB%8F%84%20%EC%A4%91%EC%95%99%EB%8C%80%ED%95%99%EA%B5%90%20%EB%85%BC%EC%88%A0%20%EA%B2%BD%EC%98%81%EA%B2%BD%EC%A0%9C%EA%B3%84%EC%97%B4%20%EB%AC%B8%EC%A0%9C.pdf', whole: true }] },
        'cau_2019': { type: 'multi', src: 'kicegg', parts: [{ label: '인문사회계열①', url: 'https://kicegg.com/files/essay-v3/es7_cau_038.pdf?name=2019%ED%95%99%EB%85%84%EB%8F%84%20%EC%A4%91%EC%95%99%EB%8C%80%ED%95%99%EA%B5%90%20%EB%85%BC%EC%88%A0%20%EC%9D%B8%EB%AC%B8%EC%82%AC%ED%9A%8C%EA%B3%84%EC%97%B4%E2%91%A0%20%EB%AC%B8%EC%A0%9C.pdf', whole: true }, { label: '인문사회계열②', url: 'https://kicegg.com/files/essay-v3/es7_cau_040.pdf?name=2019%ED%95%99%EB%85%84%EB%8F%84%20%EC%A4%91%EC%95%99%EB%8C%80%ED%95%99%EA%B5%90%20%EB%85%BC%EC%88%A0%20%EC%9D%B8%EB%AC%B8%EC%82%AC%ED%9A%8C%EA%B3%84%EC%97%B4%E2%91%A1%20%EB%AC%B8%EC%A0%9C.pdf', whole: true }, { label: '경영경제계열', url: 'https://kicegg.com/files/essay-v3/es7_cau_036.pdf?name=2019%ED%95%99%EB%85%84%EB%8F%84%20%EC%A4%91%EC%95%99%EB%8C%80%ED%95%99%EA%B5%90%20%EB%85%BC%EC%88%A0%20%EA%B2%BD%EC%98%81%EA%B2%BD%EC%A0%9C%EA%B3%84%EC%97%B4%20%EB%AC%B8%EC%A0%9C.pdf', whole: true }] },
        'khu_2023': { type: 'multi', src: 'kicegg', parts: [{ label: '인문체육계', url: 'https://kicegg.com/files/essay-v1/es_khu_039.pdf?name=2023%ED%95%99%EB%85%84%EB%8F%84%20%EA%B2%BD%ED%9D%AC%EB%8C%80%ED%95%99%EA%B5%90%20%EB%85%BC%EC%88%A0%20%EC%9D%B8%EB%AC%B8%EC%B2%B4%EC%9C%A1%EA%B3%84%20%EB%AC%B8%EC%A0%9C%C2%B7%ED%95%B4%EC%84%A4.pdf' }, { label: '사회계 오전', url: 'https://kicegg.com/files/essay-v1/es_khu_036.pdf?name=2023%ED%95%99%EB%85%84%EB%8F%84%20%EA%B2%BD%ED%9D%AC%EB%8C%80%ED%95%99%EA%B5%90%20%EB%85%BC%EC%88%A0%20%EC%82%AC%ED%9A%8C%EA%B3%84%20%EC%98%A4%EC%A0%84%20%EB%AC%B8%EC%A0%9C%C2%B7%ED%95%B4%EC%84%A4.pdf' }, { label: '사회계 오후', url: 'https://kicegg.com/files/essay-v1/es_khu_037.pdf?name=2023%ED%95%99%EB%85%84%EB%8F%84%20%EA%B2%BD%ED%9D%AC%EB%8C%80%ED%95%99%EA%B5%90%20%EB%85%BC%EC%88%A0%20%EC%82%AC%ED%9A%8C%EA%B3%84%20%EC%98%A4%ED%9B%84%20%EB%AC%B8%EC%A0%9C%C2%B7%ED%95%B4%EC%84%A4.pdf' }] },
        'khu_2021': { type: 'multi', src: 'kicegg', parts: [{ label: '인문체육계', url: 'https://kicegg.com/files/essay-v1/es_khu_005.pdf?name=2021%ED%95%99%EB%85%84%EB%8F%84%20%EA%B2%BD%ED%9D%AC%EB%8C%80%ED%95%99%EA%B5%90%20%EB%85%BC%EC%88%A0%20%EC%9D%B8%EB%AC%B8%EC%B2%B4%EC%9C%A1%EA%B3%84%20%EB%AC%B8%EC%A0%9C%C2%B7%ED%95%B4%EC%84%A4.pdf' }, { label: '사회계 오전', url: 'https://kicegg.com/files/essay-v1/es_khu_001.pdf?name=2021%ED%95%99%EB%85%84%EB%8F%84%20%EA%B2%BD%ED%9D%AC%EB%8C%80%ED%95%99%EA%B5%90%20%EB%85%BC%EC%88%A0%20%EC%82%AC%ED%9A%8C%EA%B3%84%20%EC%98%A4%EC%A0%84%20%EB%AC%B8%EC%A0%9C%C2%B7%ED%95%B4%EC%84%A4.pdf' }, { label: '사회계 오후', url: 'https://kicegg.com/files/essay-v1/es_khu_002.pdf?name=2021%ED%95%99%EB%85%84%EB%8F%84%20%EA%B2%BD%ED%9D%AC%EB%8C%80%ED%95%99%EA%B5%90%20%EB%85%BC%EC%88%A0%20%EC%82%AC%ED%9A%8C%EA%B3%84%20%EC%98%A4%ED%9B%84%20%EB%AC%B8%EC%A0%9C%C2%B7%ED%95%B4%EC%84%A4.pdf' }] },
        'khu_2020': { type: 'multi', src: 'kicegg', parts: [{ label: '인문체육계', url: 'https://kicegg.com/files/essay-v3/es7_khu_141.pdf?name=2020%ED%95%99%EB%85%84%EB%8F%84%20%EA%B2%BD%ED%9D%AC%EB%8C%80%ED%95%99%EA%B5%90%20%EB%85%BC%EC%88%A0%20%EC%9D%B8%EB%AC%B8%EC%B2%B4%EC%9C%A1%EA%B3%84%20%EB%AC%B8%EC%A0%9C%C2%B7%ED%95%B4%EC%84%A4.pdf' }, { label: '사회계 오전', url: 'https://kicegg.com/files/essay-v3/es7_khu_138.pdf?name=2020%ED%95%99%EB%85%84%EB%8F%84%20%EA%B2%BD%ED%9D%AC%EB%8C%80%ED%95%99%EA%B5%90%20%EB%85%BC%EC%88%A0%20%EC%82%AC%ED%9A%8C%EA%B3%84%20%EC%98%A4%EC%A0%84%20%EB%AC%B8%EC%A0%9C%C2%B7%ED%95%B4%EC%84%A4.pdf' }, { label: '사회계 오후', url: 'https://kicegg.com/files/essay-v3/es7_khu_139.pdf?name=2020%ED%95%99%EB%85%84%EB%8F%84%20%EA%B2%BD%ED%9D%AC%EB%8C%80%ED%95%99%EA%B5%90%20%EB%85%BC%EC%88%A0%20%EC%82%AC%ED%9A%8C%EA%B3%84%20%EC%98%A4%ED%9B%84%20%EB%AC%B8%EC%A0%9C%C2%B7%ED%95%B4%EC%84%A4.pdf' }] },
        'khu_2019': { type: 'multi', src: 'kicegg', parts: [{ label: '인문체육계', url: 'https://kicegg.com/files/essay-v3/es7_khu_121.pdf?name=2019%ED%95%99%EB%85%84%EB%8F%84%20%EA%B2%BD%ED%9D%AC%EB%8C%80%ED%95%99%EA%B5%90%20%EB%85%BC%EC%88%A0%20%EC%9D%B8%EB%AC%B8%EC%B2%B4%EC%9C%A1%EA%B3%84%20%EB%AC%B8%EC%A0%9C%C2%B7%ED%95%B4%EC%84%A4.pdf' }, { label: '사회계 오전', url: 'https://kicegg.com/files/essay-v3/es7_khu_118.pdf?name=2019%ED%95%99%EB%85%84%EB%8F%84%20%EA%B2%BD%ED%9D%AC%EB%8C%80%ED%95%99%EA%B5%90%20%EB%85%BC%EC%88%A0%20%EC%82%AC%ED%9A%8C%EA%B3%84%20%EC%98%A4%EC%A0%84%20%EB%AC%B8%EC%A0%9C%C2%B7%ED%95%B4%EC%84%A4.pdf' }, { label: '사회계 오후', url: 'https://kicegg.com/files/essay-v3/es7_khu_119.pdf?name=2019%ED%95%99%EB%85%84%EB%8F%84%20%EA%B2%BD%ED%9D%AC%EB%8C%80%ED%95%99%EA%B5%90%20%EB%85%BC%EC%88%A0%20%EC%82%AC%ED%9A%8C%EA%B3%84%20%EC%98%A4%ED%9B%84%20%EB%AC%B8%EC%A0%9C%C2%B7%ED%95%B4%EC%84%A4.pdf' }] },
        'sookmyung_2023': { type: 'multi', src: 'kicegg', parts: [{ label: '1회차', url: 'https://kicegg.com/files/essay-v1/es_sookmyung_027.pdf?name=2023%ED%95%99%EB%85%84%EB%8F%84%20%EC%88%99%EB%AA%85%EC%97%AC%EC%9E%90%EB%8C%80%ED%95%99%EA%B5%90%20%EB%85%BC%EC%88%A0%20%EC%9D%B8%EB%AC%B8%EA%B3%84%EC%97%B4%201%ED%9A%8C%EC%B0%A8%20%EB%AC%B8%EC%A0%9C.pdf', whole: true }, { label: '2회차', url: 'https://kicegg.com/files/essay-v1/es_sookmyung_029.pdf?name=2023%ED%95%99%EB%85%84%EB%8F%84%20%EC%88%99%EB%AA%85%EC%97%AC%EC%9E%90%EB%8C%80%ED%95%99%EA%B5%90%20%EB%85%BC%EC%88%A0%20%EC%9D%B8%EB%AC%B8%EA%B3%84%EC%97%B4%202%ED%9A%8C%EC%B0%A8%20%EB%AC%B8%EC%A0%9C.pdf', whole: true }] },
        'sookmyung_2021': { type: 'multi', src: 'kicegg', parts: [{ label: '1회차', url: 'https://kicegg.com/files/essay-v1/es_sookmyung_001.pdf?name=2021%ED%95%99%EB%85%84%EB%8F%84%20%EC%88%99%EB%AA%85%EC%97%AC%EC%9E%90%EB%8C%80%ED%95%99%EA%B5%90%20%EB%85%BC%EC%88%A0%20%EC%9D%B8%EB%AC%B8%EA%B3%84%EC%97%B4%201%ED%9A%8C%EC%B0%A8%20%EB%AC%B8%EC%A0%9C.pdf', whole: true }, { label: '2회차', url: 'https://kicegg.com/files/essay-v1/es_sookmyung_003.pdf?name=2021%ED%95%99%EB%85%84%EB%8F%84%20%EC%88%99%EB%AA%85%EC%97%AC%EC%9E%90%EB%8C%80%ED%95%99%EA%B5%90%20%EB%85%BC%EC%88%A0%20%EC%9D%B8%EB%AC%B8%EA%B3%84%EC%97%B4%202%ED%9A%8C%EC%B0%A8%20%EB%AC%B8%EC%A0%9C.pdf', whole: true }, { label: '3회차', url: 'https://kicegg.com/files/essay-v1/es_sookmyung_005.pdf?name=2021%ED%95%99%EB%85%84%EB%8F%84%20%EC%88%99%EB%AA%85%EC%97%AC%EC%9E%90%EB%8C%80%ED%95%99%EA%B5%90%20%EB%85%BC%EC%88%A0%20%EC%9D%B8%EB%AC%B8%EA%B3%84%EC%97%B4%203%ED%9A%8C%EC%B0%A8%20%EB%AC%B8%EC%A0%9C.pdf', whole: true }] },
        'sookmyung_2020': { type: 'multi', src: 'kicegg', parts: [{ label: '1회차', url: 'https://kicegg.com/files/essay-v4/es7_sookmyung_062.pdf?name=2020%ED%95%99%EB%85%84%EB%8F%84%20%EC%88%99%EB%AA%85%EC%97%AC%EC%9E%90%EB%8C%80%ED%95%99%EA%B5%90%20%EB%85%BC%EC%88%A0%20%EC%9D%B8%EB%AC%B8%EA%B3%84%EC%97%B4%201%ED%9A%8C%EC%B0%A8%20%EB%AC%B8%EC%A0%9C.pdf', whole: true }, { label: '2회차', url: 'https://kicegg.com/files/essay-v4/es7_sookmyung_064.pdf?name=2020%ED%95%99%EB%85%84%EB%8F%84%20%EC%88%99%EB%AA%85%EC%97%AC%EC%9E%90%EB%8C%80%ED%95%99%EA%B5%90%20%EB%85%BC%EC%88%A0%20%EC%9D%B8%EB%AC%B8%EA%B3%84%EC%97%B4%202%ED%9A%8C%EC%B0%A8%20%EB%AC%B8%EC%A0%9C.pdf', whole: true }] },
        'sookmyung_2019': { type: 'multi', src: 'kicegg', parts: [{ label: '1회차', url: 'https://kicegg.com/files/essay-v4/es7_sookmyung_048.pdf?name=2019%ED%95%99%EB%85%84%EB%8F%84%20%EC%88%99%EB%AA%85%EC%97%AC%EC%9E%90%EB%8C%80%ED%95%99%EA%B5%90%20%EB%85%BC%EC%88%A0%20%EC%9D%B8%EB%AC%B8%EA%B3%84%EC%97%B4%201%ED%9A%8C%EC%B0%A8%20%EB%AC%B8%EC%A0%9C.pdf', whole: true }, { label: '2회차', url: 'https://kicegg.com/files/essay-v4/es7_sookmyung_050.pdf?name=2019%ED%95%99%EB%85%84%EB%8F%84%20%EC%88%99%EB%AA%85%EC%97%AC%EC%9E%90%EB%8C%80%ED%95%99%EA%B5%90%20%EB%85%BC%EC%88%A0%20%EC%9D%B8%EB%AC%B8%EA%B3%84%EC%97%B4%202%ED%9A%8C%EC%B0%A8%20%EB%AC%B8%EC%A0%9C.pdf', whole: true }] },
        'hufs_2022': { type: 'multi', src: 'kicegg', parts: [{ label: '인문계열', url: 'https://kicegg.com/files/essay-v1/es_hufs_010.pdf?name=2022%ED%95%99%EB%85%84%EB%8F%84%20%ED%95%9C%EA%B5%AD%EC%99%B8%EA%B5%AD%EC%96%B4%EB%8C%80%ED%95%99%EA%B5%90%20%EB%85%BC%EC%88%A0%20%EC%9D%B8%EB%AC%B8%EA%B3%84%EC%97%B4%20%EB%AC%B8%EC%A0%9C%C2%B7%ED%95%B4%EC%84%A4.pdf' }, { label: '인문계열 3번', url: 'https://kicegg.com/files/essay-v1/es_hufs_009.pdf?name=2022%ED%95%99%EB%85%84%EB%8F%84%20%ED%95%9C%EA%B5%AD%EC%99%B8%EA%B5%AD%EC%96%B4%EB%8C%80%ED%95%99%EA%B5%90%20%EB%85%BC%EC%88%A0%20%EC%9D%B8%EB%AC%B8%EA%B3%84%EC%97%B4%203%EB%B2%88%20%EB%AC%B8%EC%A0%9C%C2%B7%ED%95%B4%EC%84%A4.pdf' }, { label: '사회계열 1번', url: 'https://kicegg.com/files/essay-v1/es_hufs_007.pdf?name=2022%ED%95%99%EB%85%84%EB%8F%84%20%ED%95%9C%EA%B5%AD%EC%99%B8%EA%B5%AD%EC%96%B4%EB%8C%80%ED%95%99%EA%B5%90%20%EB%85%BC%EC%88%A0%20%EC%82%AC%ED%9A%8C%EA%B3%84%EC%97%B4%201%EB%B2%88%20%EB%AC%B8%EC%A0%9C%C2%B7%ED%95%B4%EC%84%A4.pdf' }, { label: '사회계열 2번', url: 'https://kicegg.com/files/essay-v1/es_hufs_008.pdf?name=2022%ED%95%99%EB%85%84%EB%8F%84%20%ED%95%9C%EA%B5%AD%EC%99%B8%EA%B5%AD%EC%96%B4%EB%8C%80%ED%95%99%EA%B5%90%20%EB%85%BC%EC%88%A0%20%EC%82%AC%ED%9A%8C%EA%B3%84%EC%97%B4%202%EB%B2%88%20%EB%AC%B8%EC%A0%9C%C2%B7%ED%95%B4%EC%84%A4.pdf' }] },
        'hufs_2019': { type: 'multi', src: 'kicegg', parts: [{ label: '인문계열 오전', url: 'https://kicegg.com/files/essay-v3/es7_hufs_039.pdf?name=2019%ED%95%99%EB%85%84%EB%8F%84%20%ED%95%9C%EA%B5%AD%EC%99%B8%EA%B5%AD%EC%96%B4%EB%8C%80%ED%95%99%EA%B5%90%20%EB%85%BC%EC%88%A0%20%EC%9D%B8%EB%AC%B8%EA%B3%84%EC%97%B4%20%EC%98%A4%EC%A0%84%20%EB%AC%B8%EC%A0%9C%C2%B7%ED%95%B4%EC%84%A4.pdf' }, { label: '인문계열 오후', url: 'https://kicegg.com/files/essay-v3/es7_hufs_040.pdf?name=2019%ED%95%99%EB%85%84%EB%8F%84%20%ED%95%9C%EA%B5%AD%EC%99%B8%EA%B5%AD%EC%96%B4%EB%8C%80%ED%95%99%EA%B5%90%20%EB%85%BC%EC%88%A0%20%EC%9D%B8%EB%AC%B8%EA%B3%84%EC%97%B4%20%EC%98%A4%ED%9B%84%20%EB%AC%B8%EC%A0%9C%C2%B7%ED%95%B4%EC%84%A4.pdf' }, { label: '사회계열 오전', url: 'https://kicegg.com/files/essay-v3/es7_hufs_037.pdf?name=2019%ED%95%99%EB%85%84%EB%8F%84%20%ED%95%9C%EA%B5%AD%EC%99%B8%EA%B5%AD%EC%96%B4%EB%8C%80%ED%95%99%EA%B5%90%20%EB%85%BC%EC%88%A0%20%EC%82%AC%ED%9A%8C%EA%B3%84%EC%97%B4%20%EC%98%A4%EC%A0%84%20%EB%AC%B8%EC%A0%9C%C2%B7%ED%95%B4%EC%84%A4.pdf' }, { label: '사회계열 오후', url: 'https://kicegg.com/files/essay-v3/es7_hufs_038.pdf?name=2019%ED%95%99%EB%85%84%EB%8F%84%20%ED%95%9C%EA%B5%AD%EC%99%B8%EA%B5%AD%EC%96%B4%EB%8C%80%ED%95%99%EA%B5%90%20%EB%85%BC%EC%88%A0%20%EC%82%AC%ED%9A%8C%EA%B3%84%EC%97%B4%20%EC%98%A4%ED%9B%84%20%EB%AC%B8%EC%A0%9C%C2%B7%ED%95%B4%EC%84%A4.pdf' }] },
        'hufs_2020': { type: 'multi', src: 'kicegg', parts: [{ label: '인문계열 오전', url: 'https://kicegg.com/files/essay-v3/es7_hufs_046.pdf?name=2020%ED%95%99%EB%85%84%EB%8F%84%20%ED%95%9C%EA%B5%AD%EC%99%B8%EA%B5%AD%EC%96%B4%EB%8C%80%ED%95%99%EA%B5%90%20%EB%85%BC%EC%88%A0%20%EC%9D%B8%EB%AC%B8%EA%B3%84%EC%97%B4%20%EC%98%A4%EC%A0%84%20%EB%AC%B8%EC%A0%9C%C2%B7%ED%95%B4%EC%84%A4.pdf' }, { label: '인문계열 오후', url: 'https://kicegg.com/files/essay-v3/es7_hufs_047.pdf?name=2020%ED%95%99%EB%85%84%EB%8F%84%20%ED%95%9C%EA%B5%AD%EC%99%B8%EA%B5%AD%EC%96%B4%EB%8C%80%ED%95%99%EA%B5%90%20%EB%85%BC%EC%88%A0%20%EC%9D%B8%EB%AC%B8%EA%B3%84%EC%97%B4%20%EC%98%A4%ED%9B%84%20%EB%AC%B8%EC%A0%9C%C2%B7%ED%95%B4%EC%84%A4.pdf' }, { label: '사회계열 오전', url: 'https://kicegg.com/files/essay-v3/es7_hufs_044.pdf?name=2020%ED%95%99%EB%85%84%EB%8F%84%20%ED%95%9C%EA%B5%AD%EC%99%B8%EA%B5%AD%EC%96%B4%EB%8C%80%ED%95%99%EA%B5%90%20%EB%85%BC%EC%88%A0%20%EC%82%AC%ED%9A%8C%EA%B3%84%EC%97%B4%20%EC%98%A4%EC%A0%84%20%EB%AC%B8%EC%A0%9C%C2%B7%ED%95%B4%EC%84%A4.pdf' }, { label: '사회계열 오후', url: 'https://kicegg.com/files/essay-v3/es7_hufs_045.pdf?name=2020%ED%95%99%EB%85%84%EB%8F%84%20%ED%95%9C%EA%B5%AD%EC%99%B8%EA%B5%AD%EC%96%B4%EB%8C%80%ED%95%99%EA%B5%90%20%EB%85%BC%EC%88%A0%20%EC%82%AC%ED%9A%8C%EA%B3%84%EC%97%B4%20%EC%98%A4%ED%9B%84%20%EB%AC%B8%EC%A0%9C%C2%B7%ED%95%B4%EC%84%A4.pdf' }] },
        'hufs_2021': { type: 'multi', src: 'kicegg', parts: [{ label: '인문계열 1번', url: 'https://kicegg.com/files/essay-v1/es_hufs_004.pdf?name=2021%ED%95%99%EB%85%84%EB%8F%84%20%ED%95%9C%EA%B5%AD%EC%99%B8%EA%B5%AD%EC%96%B4%EB%8C%80%ED%95%99%EA%B5%90%20%EB%85%BC%EC%88%A0%20%EC%9D%B8%EB%AC%B8%EA%B3%84%EC%97%B4%201%EB%B2%88%20%EB%AC%B8%EC%A0%9C%C2%B7%ED%95%B4%EC%84%A4.pdf' }, { label: '인문계열 2번', url: 'https://kicegg.com/files/essay-v1/es_hufs_005.pdf?name=2021%ED%95%99%EB%85%84%EB%8F%84%20%ED%95%9C%EA%B5%AD%EC%99%B8%EA%B5%AD%EC%96%B4%EB%8C%80%ED%95%99%EA%B5%90%20%EB%85%BC%EC%88%A0%20%EC%9D%B8%EB%AC%B8%EA%B3%84%EC%97%B4%202%EB%B2%88%20%EB%AC%B8%EC%A0%9C%C2%B7%ED%95%B4%EC%84%A4.pdf' }, { label: '인문계열 3번', url: 'https://kicegg.com/files/essay-v1/es_hufs_006.pdf?name=2021%ED%95%99%EB%85%84%EB%8F%84%20%ED%95%9C%EA%B5%AD%EC%99%B8%EA%B5%AD%EC%96%B4%EB%8C%80%ED%95%99%EA%B5%90%20%EB%85%BC%EC%88%A0%20%EC%9D%B8%EB%AC%B8%EA%B3%84%EC%97%B4%203%EB%B2%88%20%EB%AC%B8%EC%A0%9C%C2%B7%ED%95%B4%EC%84%A4.pdf' }, { label: '사회계열 1번', url: 'https://kicegg.com/files/essay-v1/es_hufs_001.pdf?name=2021%ED%95%99%EB%85%84%EB%8F%84%20%ED%95%9C%EA%B5%AD%EC%99%B8%EA%B5%AD%EC%96%B4%EB%8C%80%ED%95%99%EA%B5%90%20%EB%85%BC%EC%88%A0%20%EC%82%AC%ED%9A%8C%EA%B3%84%EC%97%B4%201%EB%B2%88%20%EB%AC%B8%EC%A0%9C%C2%B7%ED%95%B4%EC%84%A4.pdf' }, { label: '사회계열 2번', url: 'https://kicegg.com/files/essay-v1/es_hufs_002.pdf?name=2021%ED%95%99%EB%85%84%EB%8F%84%20%ED%95%9C%EA%B5%AD%EC%99%B8%EA%B5%AD%EC%96%B4%EB%8C%80%ED%95%99%EA%B5%90%20%EB%85%BC%EC%88%A0%20%EC%82%AC%ED%9A%8C%EA%B3%84%EC%97%B4%202%EB%B2%88%20%EB%AC%B8%EC%A0%9C%C2%B7%ED%95%B4%EC%84%A4.pdf' }, { label: '사회계열 3번', url: 'https://kicegg.com/files/essay-v1/es_hufs_003.pdf?name=2021%ED%95%99%EB%85%84%EB%8F%84%20%ED%95%9C%EA%B5%AD%EC%99%B8%EA%B5%AD%EC%96%B4%EB%8C%80%ED%95%99%EA%B5%90%20%EB%85%BC%EC%88%A0%20%EC%82%AC%ED%9A%8C%EA%B3%84%EC%97%B4%203%EB%B2%88%20%EB%AC%B8%EC%A0%9C%C2%B7%ED%95%B4%EC%84%A4.pdf' }] },
        'dongguk_2019': { type: 'multi', src: 'kicegg', parts: [{ label: '인문계Ⅰ', url: 'https://kicegg.com/files/essay-v3/es7_dongguk_026.pdf?name=2019%ED%95%99%EB%85%84%EB%8F%84%20%EB%8F%99%EA%B5%AD%EB%8C%80%ED%95%99%EA%B5%90%20%EB%85%BC%EC%88%A0%20%EC%9D%B8%EB%AC%B8%EA%B3%84%EC%97%B4%201%EB%B2%88%20%EB%AC%B8%EC%A0%9C.pdf', whole: true }, { label: '인문계Ⅱ', url: 'https://kicegg.com/files/essay-v3/es7_dongguk_028.pdf?name=2019%ED%95%99%EB%85%84%EB%8F%84%20%EB%8F%99%EA%B5%AD%EB%8C%80%ED%95%99%EA%B5%90%20%EB%85%BC%EC%88%A0%20%EC%9D%B8%EB%AC%B8%EA%B3%84%EC%97%B4%202%EB%B2%88%20%EB%AC%B8%EC%A0%9C.pdf', whole: true }] },
        'hanyang_2019': { type: 'multi', src: 'kicegg', parts: [{ label: '인문계열', url: 'https://kicegg.com/files/essay-v3/es7_hanyang_149.pdf?name=2019%ED%95%99%EB%85%84%EB%8F%84%20%ED%95%9C%EC%96%91%EB%8C%80%ED%95%99%EA%B5%90%20%EB%85%BC%EC%88%A0%20%EC%9D%B8%EB%AC%B8%EA%B3%84%EC%97%B4%20%EB%AC%B8%EC%A0%9C.pdf', whole: true }, { label: '상경계열', url: 'https://kicegg.com/files/essay-v3/es7_hanyang_143.pdf?name=2019%ED%95%99%EB%85%84%EB%8F%84%20%ED%95%9C%EC%96%91%EB%8C%80%ED%95%99%EA%B5%90%20%EB%85%BC%EC%88%A0%20%EC%83%81%EA%B2%BD%EA%B3%84%EC%97%B4%20%EB%AC%B8%EC%A0%9C.pdf', whole: true }] },
        'cau_2022': { type: 'multi', src: 'kicegg', parts: [{ label: '인문사회계열①', url: 'https://kicegg.com/files/essay-v1/es_cau_013.pdf?name=2022%ED%95%99%EB%85%84%EB%8F%84%20%EC%A4%91%EC%95%99%EB%8C%80%ED%95%99%EA%B5%90%20%EB%85%BC%EC%88%A0%20%EC%9D%B8%EB%AC%B8%EC%82%AC%ED%9A%8C%EA%B3%84%EC%97%B4%E2%91%A0%20%EB%AC%B8%EC%A0%9C.pdf', whole: true }, { label: '인문사회계열②', url: 'https://kicegg.com/files/essay-v1/es_cau_014.pdf?name=2022%ED%95%99%EB%85%84%EB%8F%84%20%EC%A4%91%EC%95%99%EB%8C%80%ED%95%99%EA%B5%90%20%EB%85%BC%EC%88%A0%20%EC%9D%B8%EB%AC%B8%EC%82%AC%ED%9A%8C%EA%B3%84%EC%97%B4%E2%91%A1%20%EB%AC%B8%EC%A0%9C.pdf', whole: true }, { label: '경영경제계열①', url: 'https://kicegg.com/files/essay-v1/es_cau_015.pdf?name=2022%ED%95%99%EB%85%84%EB%8F%84%20%EC%A4%91%EC%95%99%EB%8C%80%ED%95%99%EA%B5%90%20%EB%85%BC%EC%88%A0%20%EA%B2%BD%EC%98%81%EA%B2%BD%EC%A0%9C%EA%B3%84%EC%97%B4%E2%91%A0%20%EB%AC%B8%EC%A0%9C.pdf', whole: true }, { label: '경영경제계열②', url: 'https://kicegg.com/files/essay-v1/es_cau_016.pdf?name=2022%ED%95%99%EB%85%84%EB%8F%84%20%EC%A4%91%EC%95%99%EB%8C%80%ED%95%99%EA%B5%90%20%EB%85%BC%EC%88%A0%20%EA%B2%BD%EC%98%81%EA%B2%BD%EC%A0%9C%EA%B3%84%EC%97%B4%E2%91%A1%20%EB%AC%B8%EC%A0%9C.pdf', whole: true }] },
        'skku_2019': { type: 'multi', src: 'kicegg', parts: [{ label: '인문계 1·2교시', url: 'https://kicegg.com/files/essay-v10/sk_2019_ann_in_q.pdf?name=2019%ED%95%99%EB%85%84%EB%8F%84%20%EC%84%B1%EA%B7%A0%EA%B4%80%EB%8C%80%ED%95%99%EA%B5%90%20%EB%85%BC%EC%88%A0%20%EC%9D%B8%EB%AC%B8%EA%B3%84%20%EB%AC%B8%EC%A0%9C.pdf', whole: true }] },
        'yonsei_2024': { type: 'multi', src: 'kicegg', parts: [{ label: '인문계열', url: 'https://kicegg.com/files/essay-v1/es_yonsei_047.pdf?name=2024%ED%95%99%EB%85%84%EB%8F%84%20%EC%97%B0%EC%84%B8%EB%8C%80%ED%95%99%EA%B5%90%20%EB%85%BC%EC%88%A0%20%EC%9D%B8%EB%AC%B8%EA%B3%84%20%EB%AC%B8%EC%A0%9C.pdf', whole: true }] },
        'hongik_2025': { type: 'report', url: 'https://cdn013.negagea.net/dgsmidc/omr/seoul/web/univ_info2025/%ED%99%8D%EC%9D%B5%EB%8C%80%ED%95%99%EA%B5%90%28%EC%84%9C%EC%9A%B8%29/%ED%99%8D%EC%9D%B5%EB%8C%80%ED%95%99%EA%B5%90%28%EC%84%9C%EC%9A%B8%29_2025%ED%95%99%EB%85%84%EB%8F%84_%EC%84%A0%ED%96%89%ED%95%99%EC%8A%B5%EC%98%81%ED%96%A5%ED%8F%89%EA%B0%80.pdf' },
        // v255: 인문논술(약술형 아님)을 보는 대학 14곳 추가(사용자 요청 2026-12-28 "인문논술 시행 대학 모든 곳 다 추가해줘"), 공개 기출 모음(기출해체분석기)의 실제 시험 문제지
        'ajou_2026': { type: 'multi', src: 'kicegg', note: '이 학년도 실제 기출은 공개된 곳이 없어, 대학이 낸 모의논술 문제지(기출해체분석기 공개 자료)입니다.', parts: [{ label: "모의 인문계열", url: 'https://kicegg.com/files/essay-v16/mk_ajou_2026_01_q.pdf', whole: true }] },
        'ajou_2025': { type: 'multi', src: 'kicegg', note: '이 학년도 실제 기출은 공개된 곳이 없어, 대학이 낸 모의논술 문제지(기출해체분석기 공개 자료)입니다.', parts: [{ label: "모의 인문계열", url: 'https://kicegg.com/files/essay-v16/mk_ajou_2025_01_q.pdf', whole: true }] },
        'ajou_2024': { type: 'multi', src: 'kicegg', note: '이 학년도 실제 기출은 공개된 곳이 없어, 대학이 낸 모의논술 문제지(기출해체분석기 공개 자료)입니다.', parts: [{ label: "모의 인문계열", url: 'https://kicegg.com/files/essay-v1/es_ajou_058.pdf', whole: true }] },
        'ajou_2023': { type: 'multi', src: 'kicegg', parts: [{ label: "인문계열", url: 'https://kicegg.com/files/essay-v1/es_ajou_044.pdf', whole: true }] },
        'ajou_2022': { type: 'multi', src: 'kicegg', note: '이 학년도 실제 기출은 공개된 곳이 없어, 대학이 낸 모의논술 문제지(기출해체분석기 공개 자료)입니다.', parts: [{ label: '실제 기출', url: 'https://www.ipga.co.kr/include/download.php?kind=forum&num=1157', note: '아주대 2022학년도 인문 논술 문항(입시 자료 게시판 iPGA에 올라온 파일)이에요. 다른 버튼은 모의논술이에요.' }, { label: "모의 인문계열", url: 'https://kicegg.com/files/hwp-pdf-v3/x11223_q.pdf', whole: true }] },
        'ajou_2021': { type: 'multi', src: 'kicegg', parts: [{ label: "인문계열 오전", url: 'https://kicegg.com/files/essay-v1/es_ajou_026.pdf', whole: true }, { label: "인문계열 오후", url: 'https://kicegg.com/files/essay-v1/es_ajou_028.pdf', whole: true }] },
        'ajou_2020': { type: 'multi', src: 'kicegg', parts: [{ label: "인문계열", url: 'https://kicegg.com/files/essay-v1/es_ajou_001.pdf', whole: true }] },
        'ajou_2019': { type: 'multi', src: 'kicegg', parts: [{ label: "인문계열", url: 'https://kicegg.com/files/essay-v3/es7_ajou_053.pdf', whole: true }] },
        'catholic_2025': { type: 'multi', src: 'kicegg', parts: [{ label: "사회계열 1번", url: 'https://kicegg.com/files/essay-v2/es_catholic_038.pdf', whole: true }, { label: "사회계열 2번", url: 'https://kicegg.com/files/essay-v2/es_catholic_039.pdf', whole: true }, { label: "사회계열 3번", url: 'https://kicegg.com/files/essay-v2/es_catholic_040.pdf', whole: true }] },
        'catholic_2024': { type: 'multi', src: 'kicegg', parts: [{ label: "사회계열", url: 'https://kicegg.com/files/essay-v2/es_catholic_035.pdf', whole: true }] },
        'catholic_2023': { type: 'multi', src: 'kicegg', parts: [{ label: "사회계열", url: 'https://kicegg.com/files/essay-v2/es_catholic_026.pdf', whole: true }] },
        'catholic_2022': { type: 'multi', src: 'kicegg', parts: [{ label: "사회계열 A형", url: 'https://kicegg.com/files/essay-v2/es_catholic_020.pdf', whole: true }, { label: "사회계열 B형", url: 'https://kicegg.com/files/essay-v2/es_catholic_021.pdf', whole: true }] },
        'catholic_2021': { type: 'multi', src: 'kicegg', parts: [{ label: "사회계열 A형", url: 'https://kicegg.com/files/essay-v2/es_catholic_013.pdf', whole: true }, { label: "사회계열 B형", url: 'https://kicegg.com/files/essay-v2/es_catholic_014.pdf', whole: true }] },
        'catholic_2020': { type: 'multi', src: 'kicegg', parts: [{ label: "사회계열", url: 'https://kicegg.com/files/essay-v2/es_catholic_007.pdf', whole: true }] },
        'catholic_2019': { type: 'multi', src: 'kicegg', parts: [{ label: "사회계열", url: 'https://kicegg.com/files/essay-v2/es_catholic_003.pdf', whole: true }] },
        'dankook_2026': { type: 'multi', src: 'kicegg', parts: [{ label: "인문계열 오전", url: 'https://kicegg.com/files/essay-v13/gf_dankook_2026_01_q.pdf', whole: true }, { label: "인문계열 오후", url: 'https://kicegg.com/files/essay-v13/gf_dankook_2026_03_q.pdf', whole: true }] },
        'dankook_2025': { type: 'multi', src: 'kicegg', parts: [{ label: "인문계열 오전", url: 'https://kicegg.com/files/essay-v2/es_dankook_045.pdf', whole: true }, { label: "인문계열 오후", url: 'https://kicegg.com/files/essay-v2/es_dankook_046.pdf', whole: true }] },
        'dankook_2024': { type: 'multi', src: 'kicegg', parts: [{ label: "인문계열 오전", url: 'https://kicegg.com/files/essay-v2/es_dankook_039.pdf', whole: true }, { label: "인문계열 오후", url: 'https://kicegg.com/files/essay-v2/es_dankook_037.pdf', whole: true }] },
        'dankook_2023': { type: 'multi', src: 'kicegg', parts: [{ label: "인문계열 오전", url: 'https://kicegg.com/files/essay-v2/es_dankook_025.pdf', whole: true }, { label: "인문계열 오후", url: 'https://kicegg.com/files/essay-v2/es_dankook_027.pdf', whole: true }] },
        'dankook_2022': { type: 'multi', src: 'kicegg', parts: [{ label: "인문계열 오전", url: 'https://kicegg.com/files/essay-v2/es_dankook_017.pdf', whole: true }, { label: "인문계열 오후", url: 'https://kicegg.com/files/essay-v2/es_dankook_019.pdf', whole: true }] },
        'dankook_2021': { type: 'multi', src: 'kicegg', parts: [{ label: "인문계열 오전", url: 'https://kicegg.com/files/essay-v2/es_dankook_009.pdf', whole: true }, { label: "인문계열 오후", url: 'https://kicegg.com/files/essay-v2/es_dankook_011.pdf', whole: true }] },
        'dankook_2020': { type: 'multi', src: 'kicegg', parts: [{ label: "인문계열 오전", url: 'https://kicegg.com/files/essay-v2/es_dankook_001.pdf', whole: true }, { label: "인문계열 오후", url: 'https://kicegg.com/files/essay-v2/es_dankook_003.pdf', whole: true }] },
        'dankook_2019': { type: 'multi', src: 'kicegg', parts: [{ label: "인문계열 오전", url: 'https://kicegg.com/files/essay-v3/es7_dankook_045.pdf', whole: true }, { label: "인문계열 오후", url: 'https://kicegg.com/files/essay-v3/es7_dankook_047.pdf', whole: true }] },
        'duksung_2026': { type: 'multi', src: 'kicegg', parts: [{ label: "인문계열", url: 'https://kicegg.com/files/essay-v13/gf_duksung_2026_01_q.pdf', whole: true }] },
        'duksung_2024': { type: 'multi', src: 'kicegg', parts: [{ label: "인문계열", url: 'https://kicegg.com/files/essay-v14/g2_duksung_2024_01_q.pdf', whole: true }] },
        'duksung_2023': { type: 'multi', src: 'kicegg', parts: [{ label: "인문계열", url: 'https://kicegg.com/files/essay-v14/g2_duksung_2023_01_q.pdf', whole: true }] },
        'duksung_2022': { type: 'multi', src: 'kicegg', parts: [{ label: "인문계열", url: 'https://kicegg.com/files/essay-v14/g2_duksung_2022_01_q.pdf', whole: true }] },
        'duksung_2021': { type: 'multi', src: 'kicegg', parts: [{ label: "인문계열", url: 'https://kicegg.com/files/essay-v14/g2_duksung_2021_01_q.pdf', whole: true }] },
        'duksung_2019': { type: 'multi', src: 'kicegg', parts: [{ label: "인문계열", url: 'https://kicegg.com/files/essay-v2/es_duksung_009.pdf', whole: true }] },
        'ewha_2026': { type: 'multi', src: 'kicegg', parts: [{ label: "인문계열Ⅰ", url: 'https://kicegg.com/files/essay-v13/gf_ewha_2026_01_q.pdf', whole: true }, { label: "인문계열Ⅱ", url: 'https://kicegg.com/files/essay-v13/gf_ewha_2026_02_q.pdf', whole: true }] },
        'ewha_2025': { type: 'multi', src: 'kicegg', parts: [{ label: "인문계열Ⅰ", url: 'https://kicegg.com/files/essay-v13/gf_ewha_2025_01_q.pdf', whole: true }, { label: "인문계열Ⅱ", url: 'https://kicegg.com/files/essay-v13/gf_ewha_2025_02_q.pdf', whole: true }] },
        'ewha_2024': { type: 'multi', src: 'kicegg', parts: [{ label: "인문계열Ⅰ", url: 'https://kicegg.com/files/essay-v14/g2_ewha_2024_07_q.pdf', whole: true }, { label: "인문계열Ⅱ", url: 'https://kicegg.com/files/essay-v14/g2_ewha_2024_08_q.pdf', whole: true }] },
        'ewha_2023': { type: 'multi', src: 'kicegg', parts: [{ label: "인문계열Ⅰ", url: 'https://kicegg.com/files/essay-v1/es_ewha_015.pdf', whole: true }, { label: "인문계열Ⅱ", url: 'https://kicegg.com/files/essay-v1/es_ewha_017.pdf', whole: true }] },
        'ewha_2022': { type: 'multi', src: 'kicegg', parts: [{ label: "인문계열Ⅰ", url: 'https://kicegg.com/files/essay-v1/es_ewha_007.pdf', whole: true }, { label: "인문계열Ⅱ", url: 'https://kicegg.com/files/essay-v1/es_ewha_009.pdf', whole: true }] },
        'ewha_2021': { type: 'multi', src: 'kicegg', parts: [{ label: "인문계열Ⅰ", url: 'https://kicegg.com/files/essay-v1/es_ewha_001.pdf', whole: true }, { label: "인문계열Ⅱ", url: 'https://kicegg.com/files/essay-v1/es_ewha_003.pdf', whole: true }] },
        'ewha_2020': { type: 'multi', src: 'kicegg', parts: [{ label: "인문계열Ⅰ", url: 'https://kicegg.com/files/essay-v3/es7_ewha_066.pdf', whole: true }, { label: "인문계열Ⅱ", url: 'https://kicegg.com/files/essay-v3/es7_ewha_068.pdf', whole: true }] },
        'ewha_2019': { type: 'multi', src: 'kicegg', parts: [{ label: "인문계열Ⅰ", url: 'https://kicegg.com/files/essay-v3/es7_ewha_050.pdf', whole: true }, { label: "인문계열Ⅱ", url: 'https://kicegg.com/files/essay-v3/es7_ewha_052.pdf', whole: true }] },
        'inha_2026': { type: 'multi', src: 'kicegg', parts: [{ label: "인문계열", url: 'https://kicegg.com/files/essay-v13/gf_inha_2026_01_q.pdf', whole: true }] },
        'inha_2025': { type: 'multi', src: 'kicegg', parts: [{ label: "인문계열", url: 'https://kicegg.com/files/essay-v13/gf_inha_2025_01_q.pdf', whole: true }] },
        'inha_2024': { type: 'multi', src: 'kicegg', parts: [{ label: "인문계열", url: 'https://kicegg.com/files/essay-v14/g2_inha_2024_01_q.pdf', whole: true }] },
        'inha_2023': { type: 'multi', src: 'kicegg', parts: [{ label: "인문계열", url: 'https://kicegg.com/files/essay-v1/es_inha_022.pdf', whole: true }] },
        'inha_2022': { type: 'multi', src: 'kicegg', parts: [{ label: "인문계열", url: 'https://kicegg.com/files/essay-v1/es_inha_011.pdf', whole: true }] },
        'inha_2021': { type: 'multi', src: 'kicegg', parts: [{ label: "인문계열", url: 'https://kicegg.com/files/essay-v1/es_inha_001.pdf', whole: true }] },
        'inha_2020': { type: 'multi', src: 'kicegg', parts: [{ label: "인문계열", url: 'https://kicegg.com/files/essay-v3/es7_inha_065.pdf', whole: true }] },
        'inha_2019': { type: 'multi', src: 'kicegg', parts: [{ label: "인문계열 오전", url: 'https://kicegg.com/files/essay-v3/es7_inha_053.pdf', whole: true }, { label: "인문계열 오후", url: 'https://kicegg.com/files/essay-v3/es7_inha_055.pdf', whole: true }] },
        'knu_2026': { type: 'multi', src: 'kicegg', parts: [{ label: "인문계열", url: 'https://kicegg.com/files/essay-v13/gf_knu_2026_02_q.pdf', whole: true }] },
        'knu_2025': { type: 'multi', src: 'kicegg', parts: [{ label: "인문계열", url: 'https://kicegg.com/files/essay-v13/gf_knu_2025_02_q.pdf', whole: true }] },
        'knu_2024': { type: 'multi', src: 'kicegg', parts: [{ label: "인문계열", url: 'https://kicegg.com/files/essay-v2/es_knu_042.pdf', whole: true }] },
        'knu_2023': { type: 'multi', src: 'kicegg', parts: [{ label: "인문계열", url: 'https://kicegg.com/files/essay-v2/es_knu_026.pdf', whole: true }] },
        'knu_2022': { type: 'multi', src: 'kicegg', parts: [{ label: "인문계열", url: 'https://kicegg.com/files/essay-v2/es_knu_013.pdf', whole: true }] },
        'knu_2021': { type: 'multi', src: 'kicegg', parts: [{ label: "인문계열", url: 'https://kicegg.com/files/essay-v2/es_knu_007.pdf', whole: true }] },
        'knu_2020': { type: 'multi', src: 'kicegg', parts: [{ label: "인문계열", url: 'https://kicegg.com/files/essay-v2/es_knu_001.pdf', whole: true }] },
        'knu_2019': { type: 'multi', src: 'kicegg', parts: [{ label: "인문계열", url: 'https://kicegg.com/files/essay-v3/es7_knu_044.pdf', whole: true }] },
        'kw_2026': { type: 'multi', src: 'kicegg', parts: [{ label: "인문계열 1교시", url: 'https://kicegg.com/files/essay-v13/gf_kw_2026_01_q.pdf', whole: true }] },
        'kw_2025': { type: 'multi', src: 'kicegg', note: '이 학년도 실제 기출은 공개된 곳이 없어, 대학이 낸 모의논술 문제지(기출해체분석기 공개 자료)입니다.', parts: [{ label: "모의 인문계열 오전", url: 'https://kicegg.com/files/essay-v2/es_kw_044.pdf', whole: true }] },
        'kw_2024': { type: 'multi', src: 'kicegg', parts: [{ label: "인문계열 오전", url: 'https://kicegg.com/files/essay-v2/es_kw_040.pdf', whole: true }] },
        'kw_2023': { type: 'multi', src: 'kicegg', parts: [{ label: "인문계열 오전", url: 'https://kicegg.com/files/essay-v2/es_kw_027.pdf', whole: true }] },
        'kw_2022': { type: 'multi', src: 'kicegg', parts: [{ label: "인문계열 오전", url: 'https://kicegg.com/files/essay-v2/es_kw_018.pdf', whole: true }] },
        'kw_2021': { type: 'multi', src: 'kicegg', parts: [{ label: "인문계열 오전", url: 'https://kicegg.com/files/essay-v2/es_kw_009.pdf', whole: true }] },
        'kw_2020': { type: 'multi', src: 'kicegg', parts: [{ label: "인문계열 오전", url: 'https://kicegg.com/files/essay-v2/es_kw_001.pdf', whole: true }] },
        'kw_2019': { type: 'multi', src: 'kicegg', parts: [{ label: "인문계열 오전", url: 'https://kicegg.com/files/essay-v3/es7_kw_043.pdf', whole: true }] },
        'pusan_2026': { type: 'multi', src: 'kicegg', parts: [{ label: "인문계열", url: 'https://kicegg.com/files/essay-v13/gf_pusan_2026_01_q.pdf', whole: true }] },
        'pusan_2025': { type: 'multi', src: 'kicegg', parts: [{ label: "인문계열", url: 'https://kicegg.com/files/essay-v13/gf_pusan_2025_01_q.pdf', whole: true }] },
        'pusan_2024': { type: 'multi', src: 'kicegg', parts: [{ label: "사회계열", url: 'https://kicegg.com/files/essay-v2/es_pusan_040.pdf', whole: true }] },
        'pusan_2023': { type: 'multi', src: 'kicegg', parts: [{ label: "사회계열", url: 'https://kicegg.com/files/essay-v2/es_pusan_035.pdf', whole: true }] },
        'pusan_2022': { type: 'multi', src: 'kicegg', parts: [{ label: "사회계열", url: 'https://kicegg.com/files/essay-v2/es_pusan_023.pdf', whole: true }] },
        'pusan_2021': { type: 'multi', src: 'kicegg', parts: [{ label: "사회계열", url: 'https://kicegg.com/files/essay-v2/es_pusan_013.pdf', whole: true }] },
        'pusan_2020': { type: 'multi', src: 'kicegg', parts: [{ label: "사회계열", url: 'https://kicegg.com/files/essay-v2/es_pusan_003.pdf', whole: true }] },
        'pusan_2019': { type: 'multi', src: 'kicegg', parts: [{ label: "사회계열 1번", url: 'https://kicegg.com/files/essay-v4/es7_pusan_055.pdf', whole: true }, { label: "사회계열 2번", url: 'https://kicegg.com/files/essay-v4/es7_pusan_056.pdf', whole: true }, { label: "사회계열 3번", url: 'https://kicegg.com/files/essay-v4/es7_pusan_057.pdf', whole: true }] },
        'sejong_2026': { type: 'multi', src: 'kicegg', parts: [{ label: "인문계열", url: 'https://kicegg.com/files/essay-v13/gf_sejong_2026_02_q.pdf', whole: true }] },
        'sejong_2025': { type: 'multi', src: 'kicegg', note: '이 학년도 실제 기출은 공개된 곳이 없어, 대학이 낸 모의논술 문제지(기출해체분석기 공개 자료)입니다.', parts: [{ label: "모의 인문계열", url: 'https://kicegg.com/files/essay-v16/mk_sejong_2025_01_q.pdf', whole: true }] },
        'sejong_2024': { type: 'multi', src: 'kicegg', parts: [{ label: "인문계열", url: 'https://kicegg.com/files/essay-v14/g2_sejong_2024_01_q.pdf', whole: true }] },
        'sejong_2023': { type: 'multi', src: 'kicegg', parts: [{ label: "인문계열", url: 'https://kicegg.com/files/essay-v2/es_sejong_042.pdf', whole: true }] },
        'sejong_2022': { type: 'multi', src: 'kicegg', parts: [{ label: "인문계열 A형", url: 'https://kicegg.com/files/essay-v2/es_sejong_026.pdf', whole: true }, { label: "인문계열 B형", url: 'https://kicegg.com/files/essay-v2/es_sejong_028.pdf', whole: true }] },
        'sejong_2021': { type: 'multi', src: 'kicegg', parts: [{ label: "인문계열 A형", url: 'https://kicegg.com/files/essay-v2/es_sejong_012.pdf', whole: true }, { label: "인문계열 B형", url: 'https://kicegg.com/files/essay-v2/es_sejong_014.pdf', whole: true }, { label: "인문계열 C형", url: 'https://kicegg.com/files/essay-v2/es_sejong_016.pdf', whole: true }] },
        'sejong_2020': { type: 'multi', src: 'kicegg', parts: [{ label: "인문계열 A형", url: 'https://kicegg.com/files/essay-v2/es_sejong_006.pdf', whole: true }, { label: "인문계열 B형", url: 'https://kicegg.com/files/essay-v2/es_sejong_007.pdf', whole: true }] },
        'sejong_2019': { type: 'multi', src: 'kicegg', parts: [{ label: "인문계열", url: 'https://kicegg.com/files/essay-v2/es_sejong_001.pdf', whole: true }] },
        'soongsil_2024': { type: 'legend', post: 1734, fallback: { type: 'multi', src: 'kicegg', note: '이 학년도 실제 기출은 공개된 곳이 없어, 대학이 낸 모의논술 문제지(기출해체분석기 공개 자료)입니다.', parts: [{ label: "모의 인문계열", url: 'https://kicegg.com/files/essay-v2/es_soongsil_034.pdf', whole: true }] } },
        'soongsil_2025': { type: 'legend', post: 1735 },
        'soongsil_2026': { type: 'legend', post: 1736 },
        'catholic_2026': { type: 'legend', post: 1714 },
        'soongsil_2023': { type: 'multi', src: 'kicegg', parts: [{ label: "인문계열", url: 'https://kicegg.com/files/essay-v2/es_soongsil_027.pdf', whole: true }] },
        'soongsil_2022': { type: 'multi', src: 'kicegg', parts: [{ label: "인문계열", url: 'https://kicegg.com/files/essay-v2/es_soongsil_020.pdf', whole: true }] },
        'soongsil_2021': { type: 'multi', src: 'kicegg', parts: [{ label: "인문계열", url: 'https://kicegg.com/files/essay-v2/es_soongsil_013.pdf', whole: true }] },
        'soongsil_2020': { type: 'multi', src: 'kicegg', parts: [{ label: "인문계열", url: 'https://kicegg.com/files/essay-v2/es_soongsil_009.pdf', whole: true }] },
        'soongsil_2019': { type: 'multi', src: 'kicegg', parts: [{ label: "상경계열", url: 'https://kicegg.com/files/essay-v2/es_soongsil_001.pdf', whole: true }] },
        'sungshin_2026': { type: 'report', url: 'https://kicegg.com/files/essay-v20/sungshin_2026_report.pdf' },
        'sungshin_2025': { type: 'multi', src: 'kicegg', parts: [{ label: "인문계열 1교시", url: 'https://kicegg.com/files/essay-v2/es_sungshin_067.pdf', whole: true }, { label: "인문계열 2교시", url: 'https://kicegg.com/files/essay-v2/es_sungshin_069.pdf', whole: true }] },
        'sungshin_2024': { type: 'multi', src: 'kicegg', parts: [{ label: "인문계열 1교시", url: 'https://kicegg.com/files/essay-v2/es_sungshin_055.pdf', whole: true }, { label: "인문계열 2교시", url: 'https://kicegg.com/files/essay-v2/es_sungshin_056.pdf', whole: true }] },
        'sungshin_2023': { type: 'multi', src: 'kicegg', parts: [{ label: "인문계열 1교시", url: 'https://kicegg.com/files/essay-v2/es_sungshin_039.pdf', whole: true }, { label: "인문계열 2교시", url: 'https://kicegg.com/files/essay-v2/es_sungshin_041.pdf', whole: true }] },
        'sungshin_2022': { type: 'multi', src: 'kicegg', parts: [{ label: "인문계열 1교시", url: 'https://kicegg.com/files/essay-v2/es_sungshin_029.pdf', whole: true }, { label: "인문계열 2교시", url: 'https://kicegg.com/files/essay-v2/es_sungshin_031.pdf', whole: true }] },
        'sungshin_2021': { type: 'multi', src: 'kicegg', parts: [{ label: "인문계열 1교시", url: 'https://kicegg.com/files/essay-v2/es_sungshin_019.pdf', whole: true }, { label: "인문계열 2교시", url: 'https://kicegg.com/files/essay-v2/es_sungshin_021.pdf', whole: true }] },
        'sungshin_2020': { type: 'multi', src: 'kicegg', parts: [{ label: "인문계열", url: 'https://kicegg.com/files/essay-v2/es_sungshin_011.pdf', whole: true }] },
        'sungshin_2019': { type: 'multi', src: 'kicegg', parts: [{ label: "인문계열 1교시", url: 'https://kicegg.com/files/essay-v2/es_sungshin_001.pdf', whole: true }, { label: "인문계열 2교시", url: 'https://kicegg.com/files/essay-v2/es_sungshin_003.pdf', whole: true }] },
        'swu_2026': { type: 'report', url: 'https://kicegg.com/files/essay-v20/swu_2026_report.pdf' },
        'swu_2025': { type: 'multi', src: 'kicegg', parts: [{ label: "사회계열 오전", url: 'https://kicegg.com/files/essay-v2/es_swu_026.pdf' }, { label: "사회계열 오후", url: 'https://kicegg.com/files/essay-v2/es_swu_027.pdf' }] },
        'swu_2024': { type: 'multi', src: 'kicegg', parts: [{ label: "사회계열 오전", url: 'https://kicegg.com/files/essay-v2/es_swu_023.pdf' }, { label: "사회계열", url: 'https://kicegg.com/files/essay-v2/es_swu_024.pdf' }] },
        'swu_2023': { type: 'multi', src: 'kicegg', parts: [{ label: "사회계열 오전", url: 'https://kicegg.com/files/essay-v2/es_swu_020.pdf' }, { label: "사회계열", url: 'https://kicegg.com/files/essay-v2/es_swu_021.pdf' }] },
        'swu_2022': { type: 'multi', src: 'kicegg', parts: [{ label: "사회계열 오전", url: 'https://kicegg.com/files/essay-v2/es_swu_017.pdf' }, { label: "사회계열", url: 'https://kicegg.com/files/essay-v2/es_swu_018.pdf' }] },
        'swu_2021': { type: 'multi', src: 'kicegg', parts: [{ label: "사회계열 오전", url: 'https://kicegg.com/files/essay-v2/es_swu_013.pdf' }, { label: "사회계열 오후", url: 'https://kicegg.com/files/essay-v2/es_swu_014.pdf' }] },
        'swu_2020': { type: 'multi', src: 'kicegg', parts: [{ label: "인문계열 1번", url: 'https://kicegg.com/files/essay-v2/es_swu_009.pdf' }, { label: "인문계열 2번", url: 'https://kicegg.com/files/essay-v2/es_swu_010.pdf' }] },
        'swu_2019': { type: 'multi', src: 'kicegg', parts: [{ label: "사회계열 1번", url: 'https://kicegg.com/files/essay-v2/es_swu_003.pdf' }, { label: "사회계열 2번", url: 'https://kicegg.com/files/essay-v2/es_swu_004.pdf' }] },
        'yonseimirae_2026': { type: 'multi', src: 'kicegg', parts: [{ label: "미래인재", url: 'https://kicegg.com/files/essay-v2/es_yonseimirae_021.pdf' }] },
        'yonseimirae_2025': { type: 'multi', src: 'kicegg', parts: [{ label: "미래인재", url: 'https://kicegg.com/files/essay-v2/es_yonseimirae_018.pdf' }] },
        'yonseimirae_2024': { type: 'multi', src: 'kicegg', parts: [{ label: "미래인재", url: 'https://kicegg.com/files/essay-v2/es_yonseimirae_012.pdf' }] },
        'yonseimirae_2023': { type: 'multi', src: 'kicegg', parts: [{ label: "미래인재", url: 'https://kicegg.com/files/essay-v2/es_yonseimirae_006.pdf' }] },
      };

      const INFO_2027_MAP = {
        yonsei: {
          quota: '2028학년도 인문논술 모집인원: 100명',
          guideUrl: 'https://admission.yonsei.ac.kr/seoul/upload/guide/20260529204109T8NZNJ.PDF',
          slots: [
            { date: '10/10(토)', time: '15:30~17:30', depts: '문과대학, 상경대학(경제학부), 경영대학, 사회과학대학, 교육학부, 진리자유학부(인문)' }
          ]
        },
        korea: {
          quota: '2028학년도 인문논술 모집인원: 179명',
          guideUrl: 'https://oku.korea.ac.kr/attach/202607/1783652032558_0.pdf',
          slots: [
            { date: '11/22(일)', time: '08:30까지 입실 (80분)', depts: '경영, 국어국문, 경제, 노어노문, 독어독문, 불어불문, 사학, 사회, 서어서문, 언어, 영어영문, 정치외교, 중어중문, 철학, 한문, 통계' },
            { date: '11/22(일)', time: '12:30까지 입실 (80분)', depts: '국어교육, 미디어, 보건정책관리학부, 식품자원경제, 심리, 역사교육, 영어교육, 자유전공, 정치외교, 지리교육, 행정' }
          ]
        },
        sogang: {
          quota: '2028학년도 인문논술 모집인원: 107명',
          guideUrl: 'https://admission.sogang.ac.kr/upload/GUIDES/20260529153528M49GH8.pdf',
          slots: [
            { date: '11/22(일)', time: '15:30 입실 (100분)', depts: '인문계열 (모집단위별로 나눠 응시)' },
            { date: '11/22(일)', time: '18:30 입실 (100분)', depts: '인문계열 (모집단위별로 나눠 응시)' }
          ]
        },
        skku: {
          quota: '2028학년도 인문논술 모집인원: 156명 (언어형 논술)',
          guideUrl: '',
          slots: [
            { date: '11/21(토)', time: '08:30~10:10', depts: '인문과학계열, 글로벌리더, 글로벌경제, 사회과학계열' },
            { date: '11/21(토)', time: '13:00~14:40', depts: '경영학, 글로벌경영' }
          ]
        },
        hanyang: {
          quota: '2028학년도 인문논술 모집인원: 107명 (인문 38명 · 상경 69명, 정책·행정·인터칼리지 인문은 상경으로 뽑아요)',
          guideUrl: '',
          slots: [
            { date: '11/28(토)', time: '09:30~11:00', depts: '상경계열' },
            { date: '11/28(토)', time: '13:30~15:00', depts: '인문·사회계열 (1회차)' },
            { date: '11/28(토)', time: '17:00~18:30', depts: '인문·사회계열 (2회차)' }
          ]
        },
        cau: {
          quota: '2028학년도 논술 전체 모두의 논술 395명 · 재학생 논술 87명 (인문만 나눈 인원은 2028 모집요강에서 확인돼요 · 2027학년도 인문 238명)',
          guideUrl: '',
          slots: [
            { date: '10/11(일) 창의형', time: '10:00~12:00', depts: '인문사회계열, 경제경영계열 (재학생 지원 가능)' },
            { date: '11/29(일) 일반형', time: '10:00~12:00', depts: '경제, 응용통계, 광고홍보학, 국어국문, 경영' },
            { date: '11/29(일) 일반형', time: '14:00~16:00', depts: '정치국제, 심리, 문헌정보, 사회복지, 사회, 도시계획/부동산, 공공인재, 미디어커뮤니케이션, 교육, 유아교육, 간호(인문), 영어영문, 유럽문화, 아시아문화, 철학, 역사' }
          ]
        },
        khu: {
          quota: '2028학년도 논술 전체 469명 (인문만 나눈 인원은 2028 모집요강에서 확인돼요 · 2027학년도 인문 166명)',
          guideUrl: '',
          slots: [
            { date: '11/21(토)', time: '09:00~11:00', depts: '인문·체육계열 (문과대학, 외국어대학, 체육대학 등)' },
            { date: '11/22(일)', time: '15:00~17:00', depts: '사회계열 (정경대학, 경영대학, 호텔관광대학 등)' }
          ]
        },
        hufs: {
          quota: '2028학년도 인문논술 모집인원: 서울캠퍼스 287명 (전부 인문 논술) · 글로벌캠퍼스는 인문·자연 합 162명',
          guideUrl: '',
          slots: [
            { date: '11/28(토)', time: '10:00~11:30', depts: '서울: 영어대학, 서양어대학, 중국학대학, 자유전공학부(서울)' },
            { date: '11/28(토)', time: '15:00~16:30', depts: '서울: 사회과학대학, 상경대학 / 글로벌: 경상대학' },
            { date: '11/29(일)', time: '10:00~11:30', depts: '서울: 아시아언어문화대학, 일본어대학, 사범대학 / 글로벌: 인문 계열' },
            { date: '11/29(일)', time: '15:00~16:30', depts: '서울: 경영대학, 국제학부' }
          ]
        },
        konkuk: {
          quota: '2028학년도 논술 전체 327명 (인문만 나눈 인원은 2028 모집요강에서 확인돼요 · 2027학년도 인문 166명)',
          guideUrl: '',
          slots: [
            { date: '11/21(토)', time: '09:20~11:00', depts: '인문 통합 모집단위' }
          ]
        },
        dongguk: {
          quota: '2028학년도 논술 전체 291명 (인문만 나눈 인원은 2028 모집요강에서 확인돼요 · 2027학년도 인문 139명)',
          guideUrl: '',
          slots: [
            { date: '11/22(일)', time: '13:00~14:40', depts: '인문계열Ⅰ 모집단위' },
            { date: '11/22(일)', time: '16:30~18:10', depts: '인문계열Ⅱ 모집단위' }
          ]
        },
        hongik: {
          quota: '2028학년도 인문논술 모집인원: 238명 (서울캠퍼스 164명, 예술학과 4명 포함 · 세종캠퍼스 74명)',
          guideUrl: '',
          slots: [
            { date: '10/4(일) 서울', time: '10:00 또는 15:00까지 입실', depts: '서울캠퍼스: 인문계열, 예술학과, 캠퍼스자율전공(인문·예능)' },
            { date: '11/22(일) 세종', time: '15:00까지 입실', depts: '세종캠퍼스: 인문계열, 캠퍼스자율전공(인문·예능)' }
          ]
        },
        sookmyung: {
          quota: '2028학년도 인문논술 모집인원: 142명',
          guideUrl: '',
          slots: [
            { date: '11/21(토)', time: '14:30~16:10 (1회차)', depts: '인문계열, 의류학과 (모집단위별)' },
            { date: '11/22(일)', time: '10:00~11:40 (2회차)', depts: '인문계열, 의류학과 (모집단위별)' }
          ]
        },
        ewha: {
          quota: '2028학년도 논술 전체 296명 (인문만 나눈 인원은 2028 모집요강에서 확인돼요 · 2027학년도 인문 154명)',
          guideUrl: '',
          slots: [
            { date: "11/28(토)", time: "인문Ⅰ 08:30~12:10 / 인문Ⅱ 14:20~18:00 (입실 포함 일정)", depts: "인문계열" }
          ]
        },
        soongsil: {
          quota: '2028학년도 논술 전체 240명 (인문만 나눈 인원은 2028 모집요강에서 확인돼요 · 2027학년도 인문 103명)',
          guideUrl: '',
          slots: [
            { date: "11/21(토)", time: "15:00~16:40", depts: "인문계열" },
            { date: "11/21(토)", time: "18:30~20:10", depts: "경상계열" }
          ]
        },
        sejong: {
          quota: '2028학년도 논술 전체 344명 (인문만 나눈 인원은 2028 모집요강에서 확인돼요 · 2027학년도 인문 59명)',
          guideUrl: '',
          slots: [
            { date: "11/28(토)", time: "09:00~11:00", depts: "인문계열" },
            { date: "11/28(토)", time: "14:00~16:00", depts: "자유전공(인문·자연)" }
          ]
        },
        swu: {
          quota: '2028학년도 인문논술 모집인원: 70명',
          guideUrl: '',
          slots: [
            { date: "11/21(토)", time: "10:00~11:30", depts: "인문사회계열 (오전반)" }
          ]
        },
        sungshin: {
          quota: '2028학년도 인문논술 모집인원: 79명',
          guideUrl: '',
          slots: [
            { date: "10/4(일)", time: "오전 10시 또는 오후 3시 (학과별)", depts: "인문계열" }
          ]
        },
        kw: {
          quota: '2028학년도 논술 전체 181명 (인문만 나눈 인원은 2028 모집요강에서 확인돼요 · 2027학년도 인문 67명)',
          guideUrl: '',
          slots: [
            { date: "11/29(일)", time: "10:00~12:00 (1교시)", depts: "인문계열" },
            { date: "11/29(일)", time: "14:30~16:30 (2교시)", depts: "인문계열" }
          ]
        },
        dankook: {
          quota: '2028학년도 논술 전체 300명 (죽전) (인문만 나눈 인원은 2028 모집요강에서 확인돼요 · 2027학년도 인문 157명)',
          guideUrl: '',
          slots: [
            { date: "10/18(일)", time: "09:30~11:30 / 15:00~17:00 (모집단위별)", depts: "인문계열" }
          ]
        },
        inha: {
          quota: '2028학년도부터 약술형 논술로 바뀌어요 (논술 전체 449명 · 2027학년도 인문 143명)',
          guideUrl: '',
          slots: [
            { date: "12/5(토)", time: "09:00~10:40", depts: "인문계열" }
          ]
        },
        ajou: {
          quota: '2028학년도 인문논술 모집인원: 43명',
          guideUrl: '',
          slots: [
            { date: "12/6(일)", time: "09:00~11:00", depts: "인문계열" }
          ]
        },
        knu: {
          quota: '2028학년도 논술 전체 551명 (인문만 나눈 인원은 2028 모집요강에서 확인돼요 · 2027학년도 인문 174명)',
          guideUrl: '',
          slots: [
            { date: "11/28(토)", time: "09:30~11:10", depts: "인문계열" }
          ]
        },
        pusan: {
          quota: '2028학년도부터 논술전형이 폐지돼요 (2027학년도 인문 104명)',
          guideUrl: '',
          slots: [
            { date: "11/28(토)", time: "15:30~17:10", depts: "인문·사회계열" }
          ]
        },
        catholic: {
          quota: '2028학년도부터 약술형 논술로 바뀌어요 (논술 전체 176명 · 2027학년도 인문 68명)',
          guideUrl: '',
          slots: [
            { date: "10/11(일)", time: "15:00~16:30", depts: "인문사회계열" }
          ]
        },
        duksung: {
          quota: '2028학년도 인문논술 모집인원: 70명',
          guideUrl: '',
          slots: [
            { date: "11/29(일)", time: "14:30~16:00", depts: "인문·사회계열" }
          ]
        },
        yonseimirae: {
          quota: '2028학년도 인문논술 모집인원: 85명',
          guideUrl: '',
          slots: [
            { date: "10/16(금)", time: "120분 (시간은 대학 공지)", depts: "인문·자연" }
          ]
        }
      };

      const EXAM_UNIV_DATA = [
        {
          id: 'yonsei', name: '연세대',
          tracks: [
            { name: '인문·사회계열 (통합)', duration: '120분', sessions: ['단일 회차 (14:00~16:00)'] }
          ],
          meta: '2문항(소문항 포함) · 영어 제시문 및 도표/수리 통계 포함 가능',
          officialUrl: 'https://www.yonsei.ac.kr/sc/2347/subview.do',
          note: ''
        },
        {
          id: 'korea', name: '고려대',
          tracks: [
            { name: '인문계열', duration: '80분', sessions: ['오전 (08:30~09:50)', '오후 (12:30~13:50)'] }
          ],
          meta: '제시문 기반 요약·비교·논증형 · 모집단위별 오전/오후 분리 시행',
          officialUrl: 'https://oku.korea.ac.kr/oku/cms/FR_CON/index.do?MENU_ID=720',
          note: '고려대 수시 논술전형은 2025학년도에 신설(부활)되었습니다. 2020~2024학년도는 모의논술 또는 입학자료실 공지를 참고하세요.'
        },
        {
          id: 'sogang', name: '서강대',
          tracks: [
            { name: '인문·사회계열 (통합)', duration: '100분', sessions: ['1차 (오전)', '2차 (오후)'] }
          ],
          meta: '2문항(각 800~1,000자 내외) · 다제시문 통합형',
          officialUrl: 'https://admission.sogang.ac.kr/enter/html/rolling/data.asp',
          note: ''
        },
        {
          id: 'skku', name: '성균관대',
          tracks: [
            { name: '언어형 (인문과학·사회과학 등)', duration: '100분', sessions: ['1교시 (오전 08:30~10:10)', '2교시 (오후)'] },
            { name: '자료제시·수리포함 (글로벌경영·경제 등)', duration: '100분', sessions: ['3교시 (오후)'] }
          ],
          meta: '3문항 · 요약/분류형 + 자료해석(도표·수치) + 견해 제시형',
          officialUrl: 'https://skkao.skku.edu/admission/html/rolling/question.html',
          note: ''
        },
        {
          id: 'hanyang', name: '한양대',
          tracks: [
            { name: '인문논술', duration: '90분', sessions: ['단일 회차'] },
            { name: '상경논술 (수리 포함)', duration: '90분', sessions: ['단일 회차'] }
          ],
          meta: '인문논술 1문항(1,200자) / 상경논술(인문 600자 + 수리 1문항)',
          officialUrl: 'https://go.hanyang.ac.kr/web/pds/pds_list.do?m_type=SUSI&ct02=ns01',
          note: ''
        },
        {
          id: 'cau', name: '중앙대',
          tracks: [
            { name: '인문사회계열', duration: '120분', sessions: ['1부 (오전)', '2부 (오후)'] },
            { name: '경영경제계열 (수리 포함)', duration: '120분', sessions: ['오후 회차'] }
          ],
          meta: '3문항 · 인문사회(언어 3문항) / 경영경제(언어 2문항 + 수리 1문항)',
          officialUrl: 'https://www.cau.ac.kr/cms/FR_CON/index.do?MENU_ID=310',
          note: ''
        },
        {
          id: 'khu', name: '경희대',
          tracks: [
            { name: '인문·체육계열', duration: '120분', sessions: ['토요일 오후', '일요일 오전'] },
            { name: '사회계열 (수리·자료 포함)', duration: '120분', sessions: ['일요일 오후 (16:30~18:10 등)'] }
          ],
          meta: '인문·체육(2문항) / 사회(언어 2문항 + 수리논술 1문항)',
          officialUrl: 'https://iphak.khu.ac.kr/submenu.do?menuurl=89BGs%2Bk748ajyySWoWlQPw%3D%3D',
          note: ''
        },
        {
          id: 'hufs', name: '한국외대',
          tracks: [
            { name: '인문계열', duration: '90분', sessions: ['토요일 오전', '토요일 오후'] },
            { name: '사회계열', duration: '90분', sessions: ['일요일 오전', '일요일 오후'] }
          ],
          meta: '3문항 · 영어 제시문 1개 포함, 분류·비판·자료해석형',
          officialUrl: 'https://www.hufs.ac.kr/hufs/11199/subview.do',
          note: ''
        },
        {
          id: 'konkuk', name: '건국대',
          tracks: [
            { name: '인문사회Ⅰ (인문·예술)', duration: '100분', sessions: ['오전 / 단일 회차'] },
            { name: '인문사회Ⅱ (상경·사회, 수리 포함)', duration: '100분', sessions: ['오후 / 단일 회차'] }
          ],
          meta: '인문사회Ⅰ(2문항) / 인문사회Ⅱ(언어 1문항 + 수리 1문항)',
          officialUrl: 'https://admission.konkuk.ac.kr/admission/37862/subview.do',
          note: ''
        },
        {
          id: 'dongguk', name: '동국대',
          tracks: [
            { name: '인문계열Ⅰ', duration: '100분', sessions: ['오전 (1교시)'] },
            { name: '인문계열Ⅱ', duration: '100분', sessions: ['오후 (13:00~14:40 등)'] }
          ],
          meta: '3문항(소문항 포함, 총 1,400자 내외) · 제시문 기반 요약·비교형',
          officialUrl: 'https://ipsi.dongguk.edu/admission/html/rolling/data.asp',
          note: ''
        },
        {
          id: 'hongik', name: '홍익대',
          tracks: [
            { name: '인문계열', duration: '120분', sessions: ['오전 (10:00~12:00)', '오후'] }
          ],
          meta: '2문항(각 800자 내외) · 단일 제시문 심층 분석 및 논증형',
          officialUrl: 'https://www.hongik.ac.kr/kr/admission/undergraduate-admission.do',
          note: ''
        },
        {
          id: 'sookmyung', name: '숙명여대',
          tracks: [
            { name: '인문계열', duration: '100분', sessions: ['1교시 (오전)', '2교시 (오후)'] }
          ],
          meta: '2문항(소문항 포함) · 제시문 요약·비교·적용형',
          officialUrl: 'https://admission.sookmyung.ac.kr/',
          note: ''
        },
        {
          id: 'ewha', name: "이화여대",
          tracks: [
            { name: "인문계열Ⅰ·Ⅱ", duration: "대학 공지 참고", sessions: [] }
          ],
          meta: "인문계열Ⅰ·Ⅱ · 제시문 기반 서술형 논술",
          officialUrl: '',
          note: ''
        },
        {
          id: 'soongsil', name: "숭실대", group: 'more',
          tracks: [
            { name: "인문·경상계열", duration: "100분", sessions: [] }
          ],
          meta: "인문계열 · 경상계열(수리 포함 가능) 서술형 논술",
          officialUrl: '',
          note: ''
        },
        {
          id: 'sejong', name: "세종대", group: 'more',
          tracks: [
            { name: "인문계열", duration: "120분", sessions: [] }
          ],
          meta: "인문계열 · 제시문 기반 서술형 논술",
          officialUrl: '',
          note: ''
        },
        {
          id: 'swu', name: "서울여대", group: 'more',
          tracks: [
            { name: "인문사회계열", duration: "90분", sessions: [] }
          ],
          meta: "인문사회계열 · 제시문 기반 서술형 논술",
          officialUrl: '',
          note: ''
        },
        {
          id: 'sungshin', name: "성신여대", group: 'more',
          tracks: [
            { name: "인문계열", duration: "대학 공지 참고", sessions: [] }
          ],
          meta: "인문계열 · 제시문 기반 서술형 논술",
          officialUrl: '',
          note: ''
        },
        {
          id: 'kw', name: "광운대", group: 'more',
          tracks: [
            { name: "인문계열", duration: "120분", sessions: [] }
          ],
          meta: "인문계열 · 제시문 기반 서술형 논술",
          officialUrl: '',
          note: ''
        },
        {
          id: 'dankook', name: "단국대", group: 'more',
          tracks: [
            { name: "인문계열", duration: "120분", sessions: [] }
          ],
          meta: "인문계열 · 제시문 기반 서술형 논술 (오전·오후)",
          officialUrl: '',
          note: ''
        },
        {
          id: 'inha', name: "인하대", group: 'more',
          tracks: [
            { name: "인문계열", duration: "100분", sessions: [] }
          ],
          meta: "인문계열 · 제시문 기반 서술형 논술",
          officialUrl: '',
          note: ''
        },
        {
          id: 'ajou', name: "아주대", group: 'more',
          tracks: [
            { name: "인문계열", duration: "120분", sessions: [] }
          ],
          meta: "인문계열 · 제시문 기반 서술형 논술",
          officialUrl: '',
          note: ''
        },
        {
          id: 'knu', name: "경북대", group: 'more',
          tracks: [
            { name: "인문계열", duration: "100분", sessions: [] }
          ],
          meta: "인문계열 · 제시문 기반 서술형 논술",
          officialUrl: '',
          note: ''
        },
        {
          id: 'pusan', name: "부산대", group: 'more',
          tracks: [
            { name: "인문·사회계열", duration: "100분", sessions: [] }
          ],
          meta: "인문·사회계열 · 제시문 기반 서술형 논술",
          officialUrl: '',
          note: ''
        },
        {
          id: 'catholic', name: "가톨릭대", group: 'more',
          tracks: [
            { name: "인문사회계열", duration: "90분", sessions: [] }
          ],
          meta: "인문사회계열 · 제시문 기반 서술형 논술",
          officialUrl: '',
          note: ''
        },
        {
          id: 'duksung', name: "덕성여대", group: 'more',
          tracks: [
            { name: "인문·사회계열", duration: "90분", sessions: [] }
          ],
          meta: "인문·사회계열 · 제시문 기반 서술형 논술",
          officialUrl: '',
          note: ''
        },
        {
          id: 'yonseimirae', name: "연세대(미래)", group: 'more',
          tracks: [
            { name: "인문(미래인재)", duration: "120분", sessions: [] }
          ],
          meta: "미래캠퍼스 인문 · 제시문 기반 서술형 논술",
          officialUrl: '',
          note: ''
        }
      ];

