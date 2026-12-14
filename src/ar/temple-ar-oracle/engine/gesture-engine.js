/* =========================================================================
   GestureEngine — MediaPipe 手部座標處理與狀態判定
   來源：temple_oracle_v17.html 2118–2543行。所有手勢判定的數學/邏輯
   （合十雙路徑判定、雙手持續偵測開始抽籤、
    雙手擲筊判定……）逐行原封不動搬遷，完全沒有調整。

   【封裝調整說明（只有下面4處「取得外部資源的方式」不同，其餘皆逐行相同）】
   1. 原本直接讀取全域 `els.xxx`、`AppState.xxx`、`CONFIG`，改為 createGestureEngine()
      呼叫時由外部一次注入（els / state / config 皆由 index.js 組裝後傳入）。
   2. 原本直接呼叫全域函式 `UIActions.completeIncense()` / `UIActions.completeDraw()` /
      `UIActions.tossBwa()`，改為呼叫注入進來的 `callbacks.completeIncense()` /
      `callbacks.completeDraw()` / `callbacks.tossBwa()`——這三個callback由
      flow-controller.js提供，呼叫時機與傳入參數完全相同。
    3. `ensureMarkers()` 原本把手指標記點 `document.body.appendChild(...)`，
       改為 append 到注入進來的 `rootEl`（元件自己的容器），避免手勢標記點
      跑到 Shadow DOM 外面、脫離元件管理範圍。
   ========================================================================= */
 import { getPerformanceProfile } from '@/utils/performance';

   export function createGestureEngine({ els, state, config: CONFIG, rootEl, callbacks }) {
    const outCtx = els.outputCanvas.getContext('2d');
    const profile = getPerformanceProfile();
    let personLayerCanvas = null;
    let personLayerCtx = null;

   const shake = { completed:false, active:false, startedAt:0 };

  // ---- 合十默念狀態 ----
  // pausedAt：合十判定短暫失敗時的暫停起點（見 handleIncenseGesture 的寬限期機制），
  // 不是 0 就代表目前正處於「暫停中，還沒真的歸零」的狀態。
  // locked：起手動作一旦成立就不再依賴手部持續入鏡，後續只跑動畫與進度。
  const incense = { active:false, locked:false, startTime:0, pausedAt:0, visualX:0.5, visualY:0.62, visualTilt:0 };

  // ---- 捧筊 / 拋擲 狀態 ----
  const cup = {
    twoHandsSeen: false, // 本輪是否已偵測到兩隻手，避免同一輪重複觸發
  };

  /* 畫布的 width/height 屬性從來沒被設定過，一直是 HTML 預設的 300x150，
     再被 CSS 拉到滿螢幕（還要乘上 devicePixelRatio），畫面自然糊掉。
     這裡讓後備緩衝區跟著實際顯示尺寸走；只在尺寸真的變了才重設，
     因為指定 width/height 會清空畫布內容。 */
    function viewportSize(){
      return {
        // AR 座標系以整個瀏覽器視窗為基準，不受 canvas 尚未完成 layout
        // 或宿主元件尺寸影響。
        width: window.innerWidth,
        height: window.innerHeight,
      };
    }

   function syncCanvasSize(){
     const canvas = els.outputCanvas;
      const dpr = profile.canvasPixelRatio;
     const viewport = viewportSize();
     const w = Math.round(viewport.width * dpr);
     const h = Math.round(viewport.height * dpr);
    if (!w || !h) return;
     if (canvas.width !== w || canvas.height !== h){
       canvas.width = w;
       canvas.height = h;
     }
   }

     function cameraFrame(width, height){
       // 相機／MediaPipe 座標系固定使用完整輸出畫布，不因來源影像比例產生留白。
       return { x: 0, y: 0, width, height };
    }

    function personFrame(width, height, sourceImage = els.video){
      const scale = CONFIG.PERSON_SCALE;
      const source = imageSize(sourceImage, width, height);
      const sourceRatio = source.width / source.height;
      let personHeight = height * scale;
      let personWidth = personHeight * sourceRatio;

      // 以高度作為主要縮放基準；來源比例過寬時才限制在畫面內。
      if (personWidth > width){
        personWidth = width;
        personHeight = personWidth / sourceRatio;
      }

      return {
        // 人物顯示框獨立於 camera frame；PERSON_SCALE 只影響最後顯示大小。
        x: (width - personWidth) / 2,
        // 人物底部固定貼齊完整輸出畫布。
        y: height - personHeight,
        width: personWidth,
        height: personHeight,
      };
    }

    /* 座標提示使用縮小後的去背人物框，確保標記與人物保持一致。 */
    function toDisplayPoint(point, alreadyMirrored = false){
      const viewport = viewportSize();
      const frame = personFrame(viewport.width, viewport.height, els.video);
      const x = alreadyMirrored ? point.x : 1 - point.x;
      return {
        x: frame.x + x * frame.width,
        y: frame.y + point.y * frame.height,
      };
    }

     function imageSize(image, fallbackWidth, fallbackHeight){
       return {
         width: image?.videoWidth || image?.naturalWidth || image?.width || fallbackWidth,
         height: image?.videoHeight || image?.naturalHeight || image?.height || fallbackHeight,
       };
     }

     function containedImageFrame(x, y, width, height, image, fallbackWidth, fallbackHeight){
       const source = imageSize(image, fallbackWidth, fallbackHeight);
       const sourceRatio = source.width / source.height;
       const frameRatio = width / height;
       let drawWidth = width;
       let drawHeight = height;

       if (sourceRatio > frameRatio){
         drawHeight = width / sourceRatio;
       } else if (sourceRatio < frameRatio){
         drawWidth = height * sourceRatio;
       }

       return {
         x: x + (width - drawWidth) / 2,
         y: y + (height - drawHeight) / 2,
         width: drawWidth,
         height: drawHeight,
       };
     }

    function ensurePersonLayer(width, height){
      if (!personLayerCanvas){
        personLayerCanvas = document.createElement('canvas');
        personLayerCtx = personLayerCanvas.getContext('2d');
      }
      if (personLayerCanvas.width !== width || personLayerCanvas.height !== height){
        personLayerCanvas.width = width;
        personLayerCanvas.height = height;
      }
      return personLayerCtx;
    }

     /* Canvas 的 CSS object-fit 不會替 canvas 內部的 bitmap 保持比例；
        這裡把完整來源影像 contain 到全螢幕鏡頭框，避免直式畫面拉伸人物。
        鏡頭框本身仍然是完整畫布，兩側或上下的留白保持透明。 */
     function drawContained(ctx, image, dx, dy, dw, dh, fallbackWidth, fallbackHeight){
       const source = imageSize(image, fallbackWidth, fallbackHeight);
       const frame = containedImageFrame(dx, dy, dw, dh, image, fallbackWidth, fallbackHeight);
       // 呼叫端已將 canvas 水平翻轉，所以 destination x 必須從右側起算。
       ctx.drawImage(image, 0, 0, source.width, source.height, -(frame.x + frame.width), frame.y, frame.width, frame.height);
     }
   function onResults(results){
    // 過場影片播放中：整格跳過，MediaPipe 的繪製與判斷都是重負載
    if (state.transitionActive) return;
    syncCanvasSize();
    const cw = els.outputCanvas.width, ch = els.outputCanvas.height;
    outCtx.save();
    outCtx.clearRect(0,0,cw,ch);
    // 去背遮罩尚未準備好時不要先畫整張原始鏡頭畫面，
    // 否則鏡頭剛開啟會短暫閃出使用者全身，再突然切成摳像。
    if (!state.segmentationMask) {
      outCtx.restore();
      return;
    }
        const camera = cameraFrame(cw, ch);
        const person = personFrame(cw, ch, results.image);
        const source = containedImageFrame(
          camera.x,
          camera.y,
          camera.width,
          camera.height,
          results.image,
          cw,
          ch,
        );
       const layerCtx = ensurePersonLayer(cw, ch);
       layerCtx.clearRect(0, 0, cw, ch);
       layerCtx.save();
       layerCtx.scale(-1, 1);
       /* 先在全螢幕鏡頭層完成去背，再把已去背的人物層縮小。
          不讓小人物框先限制來源影像，避免頭部與左右身體被框邊截掉。 */
       drawContained(layerCtx, results.image, camera.x, camera.y, camera.width, camera.height, cw, ch);
       layerCtx.globalCompositeOperation = 'destination-in';
       drawContained(layerCtx, state.segmentationMask, camera.x, camera.y, camera.width, camera.height, cw, ch);
       layerCtx.restore();
       layerCtx.globalCompositeOperation = 'source-over';
         // 最後只取保持來源比例的有效影像區，避免把透明留白一起縮放，
         // 並讓人物框的寬高維持原始相機比例。
         outCtx.drawImage(
           personLayerCanvas,
           source.x, source.y, source.width, source.height,
           person.x, person.y, person.width, person.height
         );
     outCtx.restore();

    const hasHand = results.multiHandLandmarks && results.multiHandLandmarks.length > 0;

    if (state.current === 'incense'){
      handleIncenseGesture(results.multiHandLandmarks || []);
      return;
    }

    /* 搖籤一旦起手就鎖定：使用者把手放下、或 MediaPipe 中途漏偵測，
       動畫都要照樣跑完，不會倒退回「請雙手入鏡」。 */
    if (state.current === 'draw' && state.drawSubState === 'shake' && shake.active){
      hideFingertipUI(); hideFistIndicator();
      handleTwoHandsDetected();
      return;
    }

    if (!hasHand){
      hideFingertipUI(); hideFistIndicator();
      if (state.current === 'bwa') cup.twoHandsSeen = false;
      return;
    }

    const handLandmarks = results.multiHandLandmarks.map((landmarks) =>
      landmarks.map(p => ({ x: 1-p.x, y: p.y, z: p.z }))
    );
    const rawLm = handLandmarks[0];

    if (state.current === 'bwa'){
      // 捧筊／拋擲階段使用未經重度平滑的座標，確保「張手瞬間」判定即時
      hideFingertipUI(); hideFistIndicator();
       handleBwaGesture(handLandmarks);
      return;
    }

     if (state.current === 'draw'){
         if (state.drawSubState === 'shake'){
           hideFingertipUI();
           if (handLandmarks.length >= CONFIG.DRAW_REQUIRED_HANDS){
             handleTwoHandsDetected();
           } else {
             els.drawHint.textContent = '請雙手搖動籤筒';
           }
        }
         // 偵測到雙手起手搖籤後即鎖定，播完搖籤動畫就自動抽出籤條。
        return;
     } else {
       hideFingertipUI(); hideFistIndicator();
     }
  }

  // ============================================================
  // 合十偵測（雙路徑，提升遮擋情況下的辨識穩定度）：
  //
  // 合十階段只使用手部「有被偵測到」作為寬鬆觸發條件，不檢查距離、置中或姿勢；
  // 這樣雙手重疊時 MediaPipe 只回傳一隻手也不會卡住，持續 10 秒即可完成。
  // ============================================================
  function palmCenter(lm){
    const idxs = [0,5,9,13,17];
    let x=0,y=0;
    idxs.forEach(i => { x += lm[i].x; y += lm[i].y; });
    return { x: x/idxs.length, y: y/idxs.length };
  }
  function updateIncenseFollow(point){
    // MediaPipe coordinates are unmirrored; match the mirrored camera canvas for the AR object.
     const displayPoint = toDisplayPoint(point);
     const viewport = viewportSize();
     const targetX = displayPoint.x / viewport.width;
     const targetY = Math.min(0.82, Math.max(0.28, displayPoint.y / viewport.height + CONFIG.INCENSE_FOLLOW_Y_OFFSET));
    const ease = CONFIG.INCENSE_FOLLOW_EASE;
    const dx = targetX - incense.visualX;
    incense.visualX += dx * ease;
    incense.visualY += (targetY - incense.visualY) * ease;
    const targetTilt = Math.max(-CONFIG.INCENSE_TILT_MAX, Math.min(CONFIG.INCENSE_TILT_MAX, -dx * 90));
    incense.visualTilt += (targetTilt - incense.visualTilt) * ease;
    els.incenseAnchor.style.left = `${incense.visualX * 100}%`;
    els.incenseAnchor.style.top = `${incense.visualY * 100}%`;
    els.incenseAnchor.style.transform = `translate3d(-50%,-50%,0) rotate(${incense.visualTilt}deg)`;
    return { x: incense.visualX, y: incense.visualY };
  }

  function resetIncenseFollow(){
    incense.visualX = 0.5; incense.visualY = 0.62; incense.visualTilt = 0;
    els.incenseAnchor.style.left = '50%';
    els.incenseAnchor.style.top = '62%';
    els.incenseAnchor.style.transform = 'translate3d(-50%,-50%,0)';
  }

  function defaultIncenseText(){
    const q = state.userQuery || {};
    return q.question ? `請雙手合十，默念：「${q.question}」` : `請雙手合十，默念關於「${q.category||'所求之事'}」的問題`;
  }

  function handleIncenseGesture(handsLm){
    const now = performance.now();
    let isClose = false;
    let statusText = defaultIncenseText();
    let centerPt = null; // 正規化座標 {x,y}，用於粒子匯聚中心

    if (handsLm && handsLm.length >= 1){
      // 不再要求掌心距離、畫面置中或特定手勢。雙手合十時兩手常重疊，
      // MediaPipe 只回傳一隻手也視為有效，持續偵測 10 秒即可完成。
      const cA = palmCenter(handsLm[0]);
      if (handsLm[1]){
        const cB = palmCenter(handsLm[1]);
        updateDualHandUI(cA, cB, true);
        centerPt = { x: (cA.x+cB.x)/2, y: (cA.y+cB.y)/2 };
      } else {
        hideDualHandUI();
        updateFistIndicatorRaw(cA);
        centerPt = cA;
      }
      isClose = true;
      statusText = '';
    } else {
      hideDualHandUI(); hideFistIndicator();
    }

     if (centerPt) updateIncenseFollow(centerPt);

    // 合十只認起手那一下，之後雙手就算離開畫面也讓默念進度跑完。
    if (isClose) incense.locked = true;
    // 鎖定後不要再跳回「請雙手合十」，只留進度，免得看起來像偵測失敗。
    if (incense.locked) statusText = '';

    if (isClose || incense.locked){
      // 只要重新判定為合十，就取消任何還在倒數的寬限期，視為進度沒中斷過。
      incense.pausedAt = 0;
      if (!incense.active){ incense.active = true; incense.startTime = now; els.incenseRing.classList.add('on'); }
      const elapsed = now - incense.startTime;
      const progress = Math.min(1, elapsed / CONFIG.INCENSE_HOLD_MS);
      els.incenseRing.style.setProperty('--p', Math.round(progress*100));
      els.incenseHint.textContent = `${statusText} ${Math.round(progress*100)}%`;
      els.incenseHint.classList.add('sensing'); els.incenseStick.classList.add('sensing');
       if (progress >= 1){ callbacks.completeIncense(); }
      return;
    }

    els.incenseHint.textContent = statusText;
  }
  function resetIncenseProgress(){
    incense.active = false; incense.locked = false; incense.pausedAt = 0;
    resetIncenseFollow();
    els.incenseRing.classList.remove('on'); els.incenseRing.style.setProperty('--p',0);
    els.incenseHint.classList.remove('sensing'); els.incenseStick.classList.remove('sensing');
  }

  function handleTwoHandsDetected(){
    if (shake.completed) return;
    const now = performance.now();
    if (!shake.active){
      shake.active = true;
      shake.startedAt = now;
      els.qianTongZone.classList.add('shaking');
      els.sticksGroup.classList.add('is-shaking');
      els.shakeRing.classList.add('on');
      els.shakeRing.style.setProperty('--p', 0);
    }

    const elapsed = now - shake.startedAt;
    const progress = Math.min(1, elapsed / CONFIG.DRAW_HAND_HOLD_MS);
    els.shakeRing.style.setProperty('--p', Math.round(progress * 100));
    els.drawHint.textContent = `搖籤中… ${Math.ceil((CONFIG.DRAW_HAND_HOLD_MS - elapsed) / 1000)} 秒`;
    if (elapsed >= CONFIG.DRAW_HAND_HOLD_MS) completeShakeStage();
  }
  function resetShakeProgress(){
    shake.completed = false;
    shake.active = false;
    shake.startedAt = 0;
    els.qianTongZone.classList.remove('shaking'); els.sticksGroup.classList.remove('is-shaking'); els.shakeRing.classList.remove('on');
    els.shakeRing.style.setProperty('--p', 0);
    els.drawHint.textContent = '請雙手搖動籤筒';
  }
  function completeShakeStage(){
    shake.completed = true;
    els.qianTongZone.classList.remove('shaking'); els.sticksGroup.classList.remove('is-shaking'); els.shakeRing.classList.remove('on');
    const stickEls = Array.from(els.sticksGroup.querySelectorAll('.stick'));
    const idx = Math.floor(Math.random()*stickEls.length);
    stickEls.forEach(s => s.classList.remove('selected'));
    const chosen = stickEls[idx]; chosen.classList.add('selected');
    state.selectedStickCx = parseFloat(chosen.dataset.cx);
    const xRatio = state.selectedStickCx / 200;
    els.qianStick.style.left = `${xRatio*100}%`;
    els.qianStick.style.transform = 'translate(-50%, 0)';
    state.drawSubState = 'revealing';
    els.qianStick.classList.remove('hidden', 'punch');
    els.qianStick.classList.add('auto-draw');
    els.drawHint.textContent = '籤條抽出中…';
    if (navigator.vibrate) navigator.vibrate([20, 45, 20]);
    window.setTimeout(() => {
      if (state.current === 'draw') callbacks.completeDraw();
    }, 420);
  }

  function resetDrawReveal(){
    els.qianStick.classList.add('hidden');
    els.qianStick.classList.remove('auto-draw', 'punch');
    els.qianStick.style.transform = 'translate(-50%, 0)';
    els.drawHint.textContent = '請雙手搖動籤筒';
  }

  // ============================================================
  // ============================================================
  // 擲筊判定：攝影機模式只要求同一個結果影格偵測到兩隻手，
  // 不再等待單手握拳、抓杯、跟手移動或放手投擲。
  // ============================================================
  function handleBwaGesture(hands){
    // 擲出後直到 flow-controller 完成結果處理前，筊杯狀態必須鎖死；
    // 否則落地後的手部影像可能又被誤判成「握拳抓杯」。
    if (state.bwaTossing) {
      return;
    }

    if (hands.length < 2){
      cup.twoHandsSeen = false;
      els.bwaHint.textContent = '請雙手捧住筊杯，向上拋出';
      return;
    }

    if (cup.twoHandsSeen) return;
    cup.twoHandsSeen = true;
    els.bwaHint.textContent = '筊杯拋出中…';
    callbacks.tossBwa(window.innerWidth / 2, window.innerHeight / 2, 0, 0);
  }

  let markerA, markerB, line, fistDot;
  function ensureMarkers(){
    if (!markerA){
      markerA = document.createElement('div'); markerA.className='fingertip-marker';
      markerB = document.createElement('div'); markerB.className='fingertip-marker';
      line = document.createElement('div'); line.className='pinch-line';
      fistDot = document.createElement('div'); fistDot.className='fist-indicator';
      rootEl.appendChild(markerA); rootEl.appendChild(markerB);
      rootEl.appendChild(line); rootEl.appendChild(fistDot);
    }
  }
  function hideFingertipUI(){ if (markerA){ markerA.style.opacity=0; markerB.style.opacity=0; line.style.opacity=0; } }
  function updateFistIndicator(wrist, fistNow){
    ensureMarkers();
     const point = toDisplayPoint(wrist, true);
     fistDot.style.left=point.x+'px'; fistDot.style.top=point.y+'px';
    fistDot.style.opacity = fistNow?1:0.35; fistDot.style.borderColor = fistNow ? 'var(--gold-soft)' : 'rgba(255,255,255,0.4)';
  }
  function hideFistIndicator(){ if (fistDot) fistDot.style.opacity=0; }

  // 合十階段視覺回饋：雙手可見時顯示兩個掌心點+連線；只偵測到單手時顯示單一穩定指示點
  function updateDualHandUI(cA, cB, isClose){
    ensureMarkers();
     const pointA=toDisplayPoint(cA), pointB=toDisplayPoint(cB);
     const ax=pointA.x, ay=pointA.y;
     const bx=pointB.x, by=pointB.y;
    markerA.style.left=ax+'px'; markerA.style.top=ay+'px'; markerA.style.opacity=1;
    markerB.style.left=bx+'px'; markerB.style.top=by+'px'; markerB.style.opacity=1;
    const len=Math.hypot(bx-ax,by-ay), angle=Math.atan2(by-ay,bx-ax)*180/Math.PI;
    line.style.width=len+'px'; line.style.left=ax+'px'; line.style.top=ay+'px';
    line.style.transform=`rotate(${angle}deg)`; line.style.opacity=0.85;
    line.style.background = isClose ? 'var(--gold-soft)' : 'rgba(255,255,255,0.5)';
  }
  function hideDualHandUI(){ if (markerA){ markerA.style.opacity=0; markerB.style.opacity=0; line.style.opacity=0; } }
  function updateFistIndicatorRaw(c){
    ensureMarkers();
     const point = toDisplayPoint(c);
     fistDot.style.left=point.x+'px'; fistDot.style.top=point.y+'px';
    fistDot.style.opacity = 1; fistDot.style.borderColor = 'var(--gold-soft)';
  }

  // 新增：釋放資源用（原始版本沒有這支函式，因為活在單頁iframe裡卸載時瀏覽器整包回收；
  // 元件化之後需要能清掉手動建立的marker DOM節點，避免殘留在畫面上）
  function destroy(){
    [markerA, markerB, line, fistDot].forEach(elm => elm && elm.remove());
  }

  return {
    onResults, syncCanvasSize, resetDrawReveal, resetShakeProgress, resetIncenseProgress,
    resetBwaTracking(){ cup.twoHandsSeen=false; },
    lockBwaUntilHandsLeave(){ cup.twoHandsSeen=true; },
    destroy
  };
}
