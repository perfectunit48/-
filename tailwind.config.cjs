// public/app.css 를 만드는 설정 (tools/build-css.sh 에서만 씀). 색 이름은 CSS 변수로 연결해 화면별로 바꿈.
const K = [50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 950];
const colors = {};
['slate', 'indigo', 'purple', 'violet'].forEach((n) => {
  colors[n] = {};
  K.forEach((k) => { colors[n][k] = `rgb(var(--c-${n}-${k}) / <alpha-value>)`; });
});
module.exports = {
  content: ['./public/index.html', './public/js/app/*.js', './server.js'],
  theme: { extend: { colors } }
};
