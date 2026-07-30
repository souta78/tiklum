const socket = io();

const followAlert = document.getElementById('followAlert');
const faPfp = document.getElementById('faPfp');
const faUsername = document.getElementById('faUsername');

const followQueue = [];
let showingFollow = false;

function processFollowQueue() {
  if (showingFollow || followQueue.length === 0) return;
  showingFollow = true;

  const data = followQueue.shift();
  faPfp.src = data.profilePicture || `https://api.dicebear.com/7.x/thumbs/svg?seed=${encodeURIComponent(data.username)}`;
  faUsername.textContent = `@${data.username}`;

  requestAnimationFrame(() => {
    followAlert.classList.add('visible');
  });

  setTimeout(() => {
    followAlert.classList.remove('visible');
    setTimeout(() => {
      showingFollow = false;
      processFollowQueue();
    }, 500); // wait for fade-out transition to finish
  }, 4000);
}

socket.on('follow-alert', (data) => {
  followQueue.push(data);
  processFollowQueue();
});
