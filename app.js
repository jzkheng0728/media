import { FaceLandmarker, FilesetResolver } from 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.0';

const video = document.getElementById('video');
const canvas = document.getElementById('canvas');
const ctx = canvas.getContext('2d');
const startBtn = document.getElementById('startBtn');
const stopBtn = document.getElementById('stopBtn');
const statusText = document.getElementById('statusText');
const emotionText = document.getElementById('emotionText');
const voiceHint = document.getElementById('voiceHint');
const overlayTip = document.getElementById('overlayTip');

const feedbackMap = {
  smile: {
    label: '微笑',
    speech: '你今天看起來心情不錯！'
  },
  surprised: {
    label: '驚訝',
    speech: '你剛剛似乎很驚訝，先放鬆一下吧。'
  },
  sad: {
    label: '低落',
    speech: '今天好像有點不太順心，我在這裡陪你。'
  },
  angry: {
    label: '生氣',
    speech: '深呼吸一下，先讓自己平靜下來。'
  },
  neutral: {
    label: '平靜',
    speech: '你現在的表情很平靜，很穩定。'
  }
};

let faceLandmarker = null;
let stream = null;
let currentEmotion = 'neutral';
let lastSpokenEmotion = '';
let lastSpeakAt = 0;
let isRunning = false;
let animationId = null;

const speak = (message) => {
  if (!('speechSynthesis' in window)) {
    voiceHint.textContent = '此瀏覽器不支援語音播放';
    return;
  }

  speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(message);
  utterance.lang = 'zh-TW';
  utterance.rate = 1;
  utterance.pitch = 1;
  speechSynthesis.speak(utterance);
  voiceHint.textContent = message;
};

const getBlendshape = (result, name) => {
  const categories = result.faceBlendshapes?.[0]?.categories ?? [];
  const item = categories.find((entry) => entry.categoryName === name);
  return item?.score ?? 0;
};

const inferEmotion = (result) => {
  if (!result.faceBlendshapes?.length) {
    return 'neutral';
  }

  const smile = getBlendshape(result, 'mouthSmileLeft') + getBlendshape(result, 'mouthSmileRight');
  const sad = getBlendshape(result, 'browDownLeft') + getBlendshape(result, 'browDownRight');
  const surprise = getBlendshape(result, 'jawOpen') + getBlendshape(result, 'mouthUpperUpLeft') + getBlendshape(result, 'mouthUpperUpRight');
  const angry = getBlendshape(result, 'browDownLeft') + getBlendshape(result, 'browDownRight') + getBlendshape(result, 'eyeSquintLeft') + getBlendshape(result, 'eyeSquintRight');

  if (smile >= 1.2) return 'smile';
  if (surprise >= 1.1) return 'surprised';
  if (angry >= 1.8) return 'angry';
  if (sad >= 1.0) return 'sad';
  return 'neutral';
};

const drawFaceLandmarks = (result) => {
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  if (!result.faceLandmarks?.length) return;

  ctx.strokeStyle = '#34d399';
  ctx.lineWidth = 2;

  const face = result.faceLandmarks[0];
  const points = face.map((point) => ({
    x: point.x * canvas.width,
    y: point.y * canvas.height
  }));

  const drawPolyline = (indices) => {
    ctx.beginPath();
    indices.forEach((index, i) => {
      const point = points[index];
      if (i === 0) {
        ctx.moveTo(point.x, point.y);
      } else {
        ctx.lineTo(point.x, point.y);
      }
    });
    ctx.stroke();
  };

  const outline = [
    10, 338, 297, 332, 284, 251, 389, 356,
    454, 323, 361, 288, 397, 365, 379,
    378, 400, 377, 152, 148, 176, 149,
    150, 136, 172, 58, 132, 93, 234,
    127, 162, 21, 54, 103, 67, 109
  ];

  drawPolyline(outline);

  points.forEach((point) => {
    ctx.beginPath();
    ctx.arc(point.x, point.y, 1.5, 0, Math.PI * 2);
    ctx.fillStyle = '#38bdf8';
    ctx.fill();
  });
};

const updateStatus = (message) => {
  statusText.textContent = message;
};

const stopCamera = () => {
  isRunning = false;
  cancelAnimationFrame(animationId);
  if (stream) {
    stream.getTracks().forEach((track) => track.stop());
    stream = null;
  }
  if (video.srcObject) {
    video.srcObject = null;
  }
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  overlayTip.textContent = '請先點擊「開啟攝影機」';
  startBtn.disabled = false;
  stopBtn.disabled = true;
  updateStatus('攝影機已停止');
  emotionText.textContent = '等待辨識';
  voiceHint.textContent = '未啟用';
};

const renderLoop = () => {
  if (!isRunning || !faceLandmarker || video.readyState < 2) {
    animationId = requestAnimationFrame(renderLoop);
    return;
  }

  const result = faceLandmarker.detectForVideo(video, performance.now());
  canvas.width = video.videoWidth;
  canvas.height = video.videoHeight;
  drawFaceLandmarks(result);

  const predicted = inferEmotion(result);
  currentEmotion = predicted;
  emotionText.textContent = feedbackMap[predicted]?.label ?? '未知';
  updateStatus('正在偵測表情…');

  const shouldSpeak = predicted !== lastSpokenEmotion || Date.now() - lastSpeakAt > 6000;
  if (shouldSpeak && predicted !== 'neutral') {
    speak(feedbackMap[predicted].speech);
    lastSpokenEmotion = predicted;
    lastSpeakAt = Date.now();
  }

  if (predicted === 'neutral') {
    voiceHint.textContent = '未偵測到明顯情緒變化';
  }

  overlayTip.textContent = `目前辨識：${feedbackMap[predicted]?.label ?? '未知'}`;
  animationId = requestAnimationFrame(renderLoop);
};

const startCamera = async () => {
  if (!navigator.mediaDevices?.getUserMedia) {
    updateStatus('此瀏覽器不支援攝影機存取');
    return;
  }

  try {
    startBtn.disabled = true;
    stopBtn.disabled = false;
    updateStatus('請稍候，正在載入 MediaPipe 與攝影機…');

    if (!faceLandmarker) {
      const vision = await FilesetResolver.forVisionTasks('https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.0/wasm');
      faceLandmarker = await FaceLandmarker.createFromOptions(vision, {
        baseOptions: {
          modelAssetPath: 'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task',
          delegate: 'CPU'
        },
        runningMode: 'VIDEO',
        numFaces: 1
      });
    }

    stream = await navigator.mediaDevices.getUserMedia({
      video: {
        facingMode: 'user',
        width: { ideal: 1280 },
        height: { ideal: 720 }
      },
      audio: false
    });

    video.srcObject = stream;
    await video.play();

    isRunning = true;
    overlayTip.textContent = '正在辨識表情，請面向鏡頭';
    updateStatus('攝影機已啟動，正在辨識表情…');
    voiceHint.textContent = '語音功能已就緒';
    animationId = requestAnimationFrame(renderLoop);
  } catch (error) {
    console.error(error);
    updateStatus('無法啟動攝影機，請確認瀏覽器權限或裝置支援');
    voiceHint.textContent = '無法啟用語音回饋';
    startBtn.disabled = false;
    stopBtn.disabled = true;
  }
};

startBtn.addEventListener('click', startCamera);
stopBtn.addEventListener('click', stopCamera);

window.addEventListener('beforeunload', stopCamera);
