import { FilesetResolver, PoseLandmarker } from "@mediapipe/tasks-vision";
import * as THREE from "three";
import "./style.css";

const video = document.getElementById("video");
const mount = document.getElementById("three");
const startBtn = document.getElementById("startBtn");
const statusEl = document.getElementById("status");

let poseLandmarker;
let lastVideoTime = -1;

let scene, camera, renderer;
let puppet;

const bones = {
  torso: [11, 12, 23, 24],
  head: [0],
  upperLeftArm: [11, 13],
  lowerLeftArm: [13, 15],
  upperRightArm: [12, 14],
  lowerRightArm: [14, 16],
  upperLeftLeg: [23, 25],
  lowerLeftLeg: [25, 27],
  upperRightLeg: [24, 26],
  lowerRightLeg: [26, 28]
};

function initThree() {
  scene = new THREE.Scene();

  camera = new THREE.PerspectiveCamera(55, innerWidth / innerHeight, 0.1, 100);
  camera.position.z = 8;

  renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
  renderer.setSize(innerWidth, innerHeight);
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  mount.appendChild(renderer.domElement);

  const light = new THREE.DirectionalLight(0xffffff, 2);
  light.position.set(1, 2, 4);
  scene.add(light);

  scene.add(new THREE.AmbientLight(0xffffff, 1.2));

  puppet = createPuppet();
  scene.add(puppet.root);

  addEventListener("resize", () => {
    camera.aspect = innerWidth / innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(innerWidth, innerHeight);
  });
}

function mat(color, emissive = color) {
  const m = new THREE.MeshStandardMaterial({
    color,
    emissive,
    emissiveIntensity: 0.35,
    roughness: 0.35,
    metalness: 0.1
  });
  m.depthWrite = false;
  return m;
}

function makeLimb(radius, color) {
  const geo = new THREE.CylinderGeometry(radius, radius, 1, 18);
  const mesh = new THREE.Mesh(geo, mat(color));
  return mesh;
}

function makeJoint(radius, color) {
  const geo = new THREE.SphereGeometry(radius, 24, 24);
  return new THREE.Mesh(geo, mat(color));
}

function createPuppet() {
  const root = new THREE.Group();

  const parts = {
    head: makeJoint(0.35, 0x00eaff),
    torso: new THREE.Mesh(
      new THREE.BoxGeometry(1.2, 1.6, 0.45),
      mat(0x2266ff)
    ),

    upperLeftArm: makeLimb(0.16, 0x00ffaa),
    lowerLeftArm: makeLimb(0.14, 0x00ffaa),
    upperRightArm: makeLimb(0.16, 0x00ffaa),
    lowerRightArm: makeLimb(0.14, 0x00ffaa),

    upperLeftLeg: makeLimb(0.20, 0xff44dd),
    lowerLeftLeg: makeLimb(0.17, 0xff44dd),
    upperRightLeg: makeLimb(0.20, 0xff44dd),
    lowerRightLeg: makeLimb(0.17, 0xff44dd)
  };

  const joints = {};
  for (const name of [
    "nose","leftShoulder","rightShoulder","leftElbow","rightElbow",
    "leftWrist","rightWrist","leftHip","rightHip","leftKnee",
    "rightKnee","leftAnkle","rightAnkle"
  ]) {
    joints[name] = makeJoint(0.09, 0xffffff);
    root.add(joints[name]);
  }

  for (const key in parts) root.add(parts[key]);

  // force layering: torso behind, arms on top
  parts.torso.renderOrder = 1;

  parts.upperLeftArm.renderOrder = 3;
  parts.lowerLeftArm.renderOrder = 3;
  parts.upperRightArm.renderOrder = 3;
  parts.lowerRightArm.renderOrder = 3;

  parts.upperLeftLeg.renderOrder = 2;
  parts.lowerLeftLeg.renderOrder = 2;
  parts.upperRightLeg.renderOrder = 2;
  parts.lowerRightLeg.renderOrder = 2;

  parts.head.renderOrder = 4;


  return { root, parts, joints };
}

function landmarkTo3D(lm) {
  // Billboard mode: ignore MediaPipe Z so the character stays readable
  // from the phone camera's front-facing view.
  return new THREE.Vector3(
    (0.5 - lm.x) * 7.5,
    (0.5 - lm.y) * 7.5,
    0
  );
}

function visible(lm) {
  return (lm.visibility ?? 1) > 0.3;
}

function placeJoint(mesh, pos) {
  mesh.position.copy(pos);
}

function placeLimb(mesh, a, b) {
  const mid = new THREE.Vector3().addVectors(a, b).multiplyScalar(0.5);
  const dir = new THREE.Vector3().subVectors(b, a);
  const len = dir.length();

  mesh.position.copy(mid);
  mesh.scale.set(1, len, 1);

  const quat = new THREE.Quaternion();
  quat.setFromUnitVectors(
    new THREE.Vector3(0, 1, 0),
    dir.clone().normalize()
  );

  mesh.quaternion.copy(quat);
}

function placeTorso(mesh, ls, rs, lh, rh) {
  const center = new THREE.Vector3()
    .add(ls)
    .add(rs)
    .add(lh)
    .add(rh)
    .multiplyScalar(0.25);

  const shoulderWidth = ls.distanceTo(rs);
  const torsoHeight =
    new THREE.Vector3().addVectors(ls, rs).multiplyScalar(0.5)
      .distanceTo(new THREE.Vector3().addVectors(lh, rh).multiplyScalar(0.5));

  mesh.position.copy(center);
  mesh.scale.set(
    Math.max(0.6, shoulderWidth),
    Math.max(0.8, torsoHeight),
    1
  );

  const shoulderDir = new THREE.Vector3().subVectors(rs, ls).normalize();
  const angle = Math.atan2(shoulderDir.y, shoulderDir.x);
  mesh.rotation.z = angle;
}

function updatePuppet(lm) {
  const p = lm.map(landmarkTo3D);

  const nose = p[0];
  const ls = p[11], rs = p[12];
  const le = p[13], re = p[14];
  const lw = p[15], rw = p[16];
  const lh = p[23], rh = p[24];
  const lk = p[25], rk = p[26];
  const la = p[27], ra = p[28];

  if (visible(lm[0])) {
    puppet.parts.head.visible = true;
    puppet.parts.head.position.copy(nose).add(new THREE.Vector3(0, 0.35, 0));
  } else {
    puppet.parts.head.visible = false;
  }

  if (visible(lm[11]) && visible(lm[12]) && visible(lm[23]) && visible(lm[24])) {
    puppet.parts.torso.visible = true;
    placeTorso(puppet.parts.torso, ls, rs, lh, rh);
  } else {
    puppet.parts.torso.visible = false;
  }

  const limbMap = [
    ["upperLeftArm", 11, 13],
    ["lowerLeftArm", 13, 15],
    ["upperRightArm", 12, 14],
    ["lowerRightArm", 14, 16],
    ["upperLeftLeg", 23, 25],
    ["lowerLeftLeg", 25, 27],
    ["upperRightLeg", 24, 26],
    ["lowerRightLeg", 26, 28]
  ];

  for (const [name, a, b] of limbMap) {
    const mesh = puppet.parts[name];
    if (visible(lm[a]) && visible(lm[b])) {
      mesh.visible = true;
      placeLimb(mesh, p[a], p[b]);
    } else {
      mesh.visible = false;
    }
  }

  const jointMap = {
    nose: 0,
    leftShoulder: 11,
    rightShoulder: 12,
    leftElbow: 13,
    rightElbow: 14,
    leftWrist: 15,
    rightWrist: 16,
    leftHip: 23,
    rightHip: 24,
    leftKnee: 25,
    rightKnee: 26,
    leftAnkle: 27,
    rightAnkle: 28
  };

  for (const [name, index] of Object.entries(jointMap)) {
    const joint = puppet.joints[name];
    joint.visible = visible(lm[index]);
    if (joint.visible) placeJoint(joint, p[index]);
  }
}

async function setupPose() {
  statusEl.textContent = "Loading 3D body tracker...";

  const vision = await FilesetResolver.forVisionTasks(
    "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm"
  );

  poseLandmarker = await PoseLandmarker.createFromOptions(vision, {
    baseOptions: {
      modelAssetPath:
        "https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task",
      delegate: "CPU"
    },
    runningMode: "VIDEO",
    numPoses: 1,
    minPoseDetectionConfidence: 0.25,
    minPosePresenceConfidence: 0.25,
    minTrackingConfidence: 0.25
  });

  statusEl.textContent = "Ready. Step back.";
}

async function startCamera() {
  startBtn.disabled = true;

  try {
    initThree();
    await setupPose();

    const stream = await navigator.mediaDevices.getUserMedia({
      video: {
        facingMode: "user",
        width: { ideal: 640 },
        height: { ideal: 480 }
      },
      audio: false
    });

    video.srcObject = stream;
    await video.play();

    statusEl.textContent = "Camera running. Step back for full body.";
    requestAnimationFrame(loop);
  } catch (err) {
    console.error(err);
    statusEl.textContent = "Error: " + err.message;
    startBtn.disabled = false;
  }
}

function loop() {
  let poses = [];

  if (
    poseLandmarker &&
    video.readyState >= 2 &&
    video.currentTime !== lastVideoTime
  ) {
    lastVideoTime = video.currentTime;
    const result = poseLandmarker.detectForVideo(video, performance.now());
    poses = result.landmarks || [];
  }

  if (poses.length) {
    updatePuppet(poses[0]);
    statusEl.textContent = "3D puppet tracking.";
  } else {
    statusEl.textContent = "No body detected. Step back.";
  }

  renderer.render(scene, camera);
  requestAnimationFrame(loop);
}

startBtn.onclick = startCamera;
