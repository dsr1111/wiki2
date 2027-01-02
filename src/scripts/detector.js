// 기존 app/detector.js 를 옮긴 것
// 파일 전체를 init() 안에 넣어, 이 페이지에 들어올 때마다 처음 상태로 다시 시작합니다.
// (여러 파일은 기존처럼 같은 범위를 쓰도록 실행 순서대로 이어 붙임)
// onReady: 기존 DOMContentLoaded / load 자리 — 원래처럼 나머지 코드가 다 실행된 뒤에 돔
// signal: 페이지를 떠날 때 abort 됨 — document/window 이벤트나 타이머 정리에 사용
import { getDigimonData, initAdminLoader } from './page.js';
import { t, tr, term, isEn, loadNames } from './i18n.js';
// 패턴 설명 (위키 문장 틀) → 영어. 디지몬 이름·효과는 게임 영어판 표기
const GIMMICK_EN = [
    [/첫 피격 시 특정 확률로 (.+?)(?:으로|로) 진화/, (m, d) => `On first hit, has a chance to evolve into ${tr(d)}`],
    [/동일한 몹 (\d+)마리가 등장/, (m, n) => `${n} of the same mob appear`],
    [/HP가 (약 )?(.+?) 이하일 때 체력 회복/, (m, a, v) => `Recovers HP when HP is ${a ? 'about ' : ''}${v} or less`],
    [/HP가 (약 )?(.+?) 이하(?:일 때|로 내려갈 경우) (.+?)(?:으로|로) 진화/, (m, a, v, d) => `Evolves into ${tr(d)} when HP drops to ${a ? 'about ' : ''}${v} or less`],
    [/HP가 (약 )?(.+?) 이하일 때 아군 전체 (\S+)/, (m, a, v, e) => `Inflicts ${term(e)} on all allies when HP is ${a ? 'about ' : ''}${v} or less`],
];
const gimmickEn = (html) => (isEn() ? String(html).split(/(<br\s*\/?>|\n)/).map((line) => {
    for (const [re, to] of GIMMICK_EN) if (re.test(line)) return line.replace(re, to);
    return tr(line);
}).join('') : html);

export function init(signal, onReady) {
// ===== 기존 app/detector.js =====

let detectorData = null;
let digimonGlobalData = null;
let selectedDetector = null;
let selectedDigimon = null;

// 신규 탐지기의 전투 중 진화 연결
const detectorEvolutions = {
    '미라쥬가오가몬 탐지기': { from: '미라쥬가오가몬', to: '미라쥬가오가몬:버스트모드' },
    '브롯사몬 탐지기': { from: '브롯사몬', to: '블룸로드몬' },
    '황제드라몬:드래곤모드 탐지기': { from: '황제드라몬:드래곤모드', to: '황제드라몬:드래곤모드(감염)' },
    '알파몬 탐지기': { from: '알파몬', to: '알파몬:왕룡검' }
};

// JSON 데이터 로드
const DETECTOR_JSON_URL = 'https://media.dsrwiki.com/data/csv/detector.json';
Promise.all([
    fetch(DETECTOR_JSON_URL).then(res => res.json()),
    getDigimonData(),
    loadNames(),
]).then(([detector, digimon]) => {
    detectorData = detector;
    digimonGlobalData = digimon;
    populateDetectorGrid();
    document.dispatchEvent(new CustomEvent('detector:loaded'));
});

// 관리자 도구가 저장한 뒤 다시 불러올 때 사용 (선택했던 탐지기/디지몬 유지)
window.DSRDetector = {
    get data() { return detectorData; },
    get digimon() { return digimonGlobalData; },
    async reload() {
        const keepDetector = selectedDetector;
        const keepDigimon = selectedDigimon;
        detectorData = await fetch(`${DETECTOR_JSON_URL}?t=${Date.now()}`, { cache: 'no-store' }).then(res => res.json());
        populateDetectorGrid();
        document.getElementById('digimonGrid').classList.add('hidden');
        document.getElementById('mapContainer').classList.add('hidden');
        const detectorButton = keepDetector && [...document.querySelectorAll('.detector-button')].find(b => b.dataset.detector === keepDetector);
        if (!detectorButton) return;
        detectorButton.click();
        const digimonButton = keepDigimon && [...document.querySelectorAll('.digimon-button')].find(b => b.dataset.digimon === keepDigimon);
        digimonButton?.click();
    },
};

// 관리자 도구 (page.js 의 initAdminLoader)
if (document.readyState === 'loading') onReady(() => initAdminLoader(signal, 'detector-admin', 'DSRDetectorAdmin'));
else initAdminLoader(signal, 'detector-admin', 'DSRDetectorAdmin');

// 탐지기 버튼 그리드 생성
function populateDetectorGrid() {
    const detectorGrid = document.getElementById('detectorGrid');
    detectorGrid.innerHTML = '';
    Object.keys(detectorData).forEach(detector => {
        // 몬스터 정보가 있는 탐지기만 표시하고 상자 구성품 항목은 제외
        if (detectorData[detector]?.['악역 디지몬']) {
            const button = document.createElement('button');
            button.className = 'detector-button';
            button.dataset.detector = detector;
            // 변조된 스파이럴 탐지기는 스파이럴 탐지기 이미지 사용
            let imgSrc = `https://media.dsrwiki.com/dsrwiki/item/${detector.replace(/:/g, '_')}.webp`;
            if (detector.replace(/\s/g, '') === '변조된스파이럴탐지기') {
                imgSrc = 'https://media.dsrwiki.com/dsrwiki/item/스파이럴 탐지기.webp';
            }
            const img = document.createElement('img');
            img.src = imgSrc;
            img.alt = detector;
            const span = document.createElement('span');
            span.textContent = tr(detector);
            button.appendChild(img);
            button.appendChild(span);
            button.addEventListener('click', () => {
                // 이전에 선택된 버튼의 스타일 제거
                const prevSelected = document.querySelector('.detector-button.selected');
                if (prevSelected) prevSelected.classList.remove('selected');
                button.classList.add('selected');
                selectedDetector = detector;
                selectedDigimon = null;
                populateDigimonGrid(detector);
                document.getElementById('digimonGrid').classList.remove('hidden');
                document.getElementById('mapContainer').classList.add('hidden');
            });
            detectorGrid.appendChild(button);
        }
    });
}

// 디지몬 버튼 그리드 생성
function populateDigimonGrid(detector) {
    const digimonGrid = document.getElementById('digimonGrid');
    digimonGrid.innerHTML = '';
    document.getElementById('digimonInfoCard').classList.add('hidden');
    document.getElementById('digimonInfoCard').innerHTML = '';
    document.getElementById('digimonMechanicCard').classList.add('hidden');
    document.getElementById('digimonMechanicCard').innerHTML = '';
    const digimons = detectorData[detector]['악역 디지몬'];
    Object.keys(digimons).forEach(digimon => {
        if (digimon === detectorEvolutions[detector]?.to) return;
        if (digimon !== '베놈묘티스몬' && digimon !== '베리얼묘티스몬' && digimon !== '로제몬:버스트모드' && digimon !== '마왕몬' && digimon !== '레이브몬:버스트모드' && digimon !== '반쵸레오몬:버스트모드' && digimon !== '크레니엄몬' && digimon !== '주작몬' && digimon !== '청룡몬' && digimon !== '백호몬' && digimon !== '현무몬' && (digimon !== '로더레오몬' || detector === '로더레오몬 탐지기')) {
            const button = document.createElement('button');
            button.className = 'digimon-button';
            button.dataset.digimon = digimon;
            const imgBg = document.createElement('div');
            imgBg.className = 'digimon-img-bg';
            const img = document.createElement('img');
            const imageName = digimon.replace(/:/g, '_');
            img.src = `https://media.dsrwiki.com/dsrwiki/digimon/${imageName}/${imageName}.webp`;
            img.alt = digimon;
            imgBg.appendChild(img);
            const span = document.createElement('span');
            span.textContent = tr(digimon);
            button.appendChild(imgBg);
            button.appendChild(span);
            button.addEventListener('click', () => {
                // 이전에 선택된 버튼의 스타일 제거
                const prevSelected = document.querySelector('.digimon-button.selected');
                if (prevSelected) prevSelected.classList.remove('selected');
                button.classList.add('selected');
                selectedDigimon = digimon;
                showMapAndMarker(selectedDetector, selectedDigimon);
                showDigimonInfo(selectedDetector, selectedDigimon);

                appendDetectorEvolutionButton(detector, digimon);

                // 안드로몬이 아닌 다른 디지몬 선택 시 크레니엄몬 버튼 제거
                if (digimon !== '안드로몬' && detector === '보급형 탐지기') {
                    const venomButton = document.querySelector('.digimon-button[data-digimon="크레니엄몬"]');
                    if (venomButton) {
                        venomButton.remove();
                    }
                }

                // 묘티스몬이 아닌 다른 디지몬 선택 시 베놈묘티스몬 버튼 제거
                if (digimon !== '묘티스몬' && detector === '현실 세계 A형 탐지기') {
                    const venomButton = document.querySelector('.digimon-button[data-digimon="베놈묘티스몬"]');
                    if (venomButton) {
                        venomButton.remove();
                    }
                }

                // 로제몬이 아닌 다른 디지몬 선택 시 로제몬:버스트모드 버튼 제거
                if (digimon !== '로제몬' && detector === '로제몬 탐지기') {
                    const burstButton = document.querySelector('.digimon-button[data-digimon="로제몬:버스트모드"]');
                    if (burstButton) {
                        burstButton.remove();
                    }
                }

                // 블랙세라피몬이 아닌 다른 디지몬 선택 시 마왕몬 버튼 제거
                if (digimon !== '블랙세라피몬' && detector === '타락한 세라피몬 탐지기') {
                    const mawangButton = document.querySelector('.digimon-button[data-digimon="마왕몬"]');
                    if (mawangButton) {
                        mawangButton.remove();
                    }
                }

                // 레이브몬 아닌 다른 디지몬 선택 시 레이브몬:버스트모드 버튼 제거
                if (digimon !== '레이브몬' && detector === '레이브몬 탐지기') {
                    const mawangButton = document.querySelector('.digimon-button[data-digimon="레이브몬:버스트모드"]');
                    if (mawangButton) {
                        mawangButton.remove();
                    }
                }

                // 반쵸레오몬 아닌 다른 디지몬 선택 시 반쵸레오몬:버스트모드 버튼 제거
                if (digimon !== '반쵸레오몬' && detector === '반쵸레오몬 탐지기') {
                    const mawangButton = document.querySelector('.digimon-button[data-digimon="반쵸레오몬:버스트모드"]');
                    if (mawangButton) {
                        mawangButton.remove();
                    }
                }

                // 트리케라몬 아닌 다른 디지몬 선택 시 청룡몬 버튼 제거
                if (digimon !== '트리케라몬' && detector === '계곡 탐지기') {
                    const mawangButton = document.querySelector('.digimon-button[data-digimon="청룡몬"]');
                    if (mawangButton) {
                        mawangButton.remove();
                    }
                }

                // 히포그리포몬 아닌 다른 디지몬 선택 시 주작몬 버튼 제거
                if (digimon !== '히포그리포몬' && detector === '현실 세계 B형 탐지기') {
                    const mawangButton = document.querySelector('.digimon-button[data-digimon="주작몬"]');
                    if (mawangButton) {
                        mawangButton.remove();
                    }
                }

                // 매드레오몬 아닌 다른 디지몬 선택 시 로더레오몬 버튼 제거
                if (digimon !== '매드레오몬' && detector === '특수 탐지기') {
                    const mawangButton = document.querySelector('.digimon-button[data-digimon="로더레오몬"]');
                    if (mawangButton) {
                        mawangButton.remove();
                    }
                }

                // 로더레오몬 아닌 다른 디지몬 선택 시 백호몬 버튼 제거 (로더레오몬 탐지기)
                if (digimon !== '로더레오몬' && detector === '로더레오몬 탐지기') {
                    const baekhoButton = document.querySelector('.digimon-button[data-digimon="백호몬"]');
                    if (baekhoButton) {
                        baekhoButton.remove();
                    }
                }

                // 현무몬 아닌 다른 디지몬 선택 시 백호몬 버튼 제거
                if (digimon !== '현무몬' && detector === '신형 탐지기') {
                    const baekhoButton = document.querySelector('.digimon-button[data-digimon="현무몬"]');
                    if (baekhoButton) {
                        baekhoButton.remove();
                    }
                }

                // 안드로몬 선택 시 크레니엄몬 버튼 추가
                if (digimon === '안드로몬' && detector === '보급형 탐지기') {
                    // 이미 크레니엄몬 버튼이 있는지 확인
                    const existingVenomButton = document.querySelector('.digimon-button[data-digimon="크레니엄몬"]');
                    if (!existingVenomButton) {
                        const venomButton = document.createElement('button');
                        venomButton.className = 'digimon-button';
                        venomButton.dataset.digimon = '크레니엄몬';
                        const venomImgBg = document.createElement('div');
                        venomImgBg.className = 'digimon-img-bg';
                        const venomImg = document.createElement('img');
                        venomImg.src = 'https://media.dsrwiki.com/dsrwiki/digimon/크레니엄몬/크레니엄몬.webp';
                        venomImg.alt = '크레니엄몬';
                        venomImgBg.appendChild(venomImg);
                        const venomSpan = document.createElement('span');
                        venomSpan.textContent = tr('크레니엄몬');
                        venomButton.appendChild(venomImgBg);
                        venomButton.appendChild(venomSpan);
                        venomButton.addEventListener('click', () => {
                            const prevSelected = document.querySelector('.digimon-button.selected');
                            if (prevSelected) prevSelected.classList.remove('selected');
                            venomButton.classList.add('selected');
                            selectedDigimon = '크레니엄몬';
                            showMapAndMarker(selectedDetector, selectedDigimon);
                            showDigimonInfo(selectedDetector, selectedDigimon);
                        });
                        digimonGrid.appendChild(venomButton);
                    }
                }

                // 묘티스몬 선택 시 베놈묘티스몬 버튼 추가
                if (digimon === '묘티스몬' && detector === '현실 세계 A형 탐지기') {
                    // 이미 베놈묘티스몬 버튼이 있는지 확인
                    const existingVenomButton = document.querySelector('.digimon-button[data-digimon="베놈묘티스몬"]');
                    if (!existingVenomButton) {
                        const venomButton = document.createElement('button');
                        venomButton.className = 'digimon-button';
                        venomButton.dataset.digimon = '베놈묘티스몬';
                        const venomImgBg = document.createElement('div');
                        venomImgBg.className = 'digimon-img-bg';
                        const venomImg = document.createElement('img');
                        venomImg.src = 'https://media.dsrwiki.com/dsrwiki/digimon/베놈묘티스몬/베놈묘티스몬.webp';
                        venomImg.alt = '베놈묘티스몬';
                        venomImgBg.appendChild(venomImg);
                        const venomSpan = document.createElement('span');
                        venomSpan.textContent = tr('베놈묘티스몬');
                        venomButton.appendChild(venomImgBg);
                        venomButton.appendChild(venomSpan);
                        venomButton.addEventListener('click', () => {
                            const prevSelected = document.querySelector('.digimon-button.selected');
                            if (prevSelected) prevSelected.classList.remove('selected');
                            venomButton.classList.add('selected');
                            selectedDigimon = '베놈묘티스몬';
                            showMapAndMarker(selectedDetector, selectedDigimon);
                            showDigimonInfo(selectedDetector, selectedDigimon);
                        });
                        digimonGrid.appendChild(venomButton);
                    }
                }

                // 로제몬 선택 시 로제몬:버스트모드 버튼 추가
                if (digimon === '로제몬' && detector === '로제몬 탐지기') {
                    // 이미 로제몬:버스트모드 버튼이 있는지 확인
                    const existingBurstButton = document.querySelector('.digimon-button[data-digimon="로제몬:버스트모드"]');
                    if (!existingBurstButton) {
                        const burstButton = document.createElement('button');
                        burstButton.className = 'digimon-button';
                        burstButton.dataset.digimon = '로제몬:버스트모드';
                        const burstImgBg = document.createElement('div');
                        burstImgBg.className = 'digimon-img-bg';
                        const burstImg = document.createElement('img');
                        burstImg.src = 'https://media.dsrwiki.com/dsrwiki/digimon/로제몬_버스트모드/로제몬_버스트모드.webp';
                        burstImg.alt = '로제몬:버스트모드';
                        burstImgBg.appendChild(burstImg);
                        const burstSpan = document.createElement('span');
                        burstSpan.textContent = tr('로제몬:버스트모드');
                        burstButton.appendChild(burstImgBg);
                        burstButton.appendChild(burstSpan);
                        burstButton.addEventListener('click', () => {
                            const prevSelected = document.querySelector('.digimon-button.selected');
                            if (prevSelected) prevSelected.classList.remove('selected');
                            burstButton.classList.add('selected');
                            selectedDigimon = '로제몬:버스트모드';
                            showMapAndMarker(selectedDetector, selectedDigimon);
                            showDigimonInfo(selectedDetector, selectedDigimon);
                        });
                        digimonGrid.appendChild(burstButton);
                    }
                }

                // 블랙세라피몬 선택 시 마왕몬 버튼 추가
                if (digimon === '블랙세라피몬' && detector === '타락한 세라피몬 탐지기') {
                    // 이미 마왕몬 버튼이 있는지 확인
                    const existingMawangButton = document.querySelector('.digimon-button[data-digimon="마왕몬"]');
                    if (!existingMawangButton) {
                        const mawangButton = document.createElement('button');
                        mawangButton.className = 'digimon-button';
                        mawangButton.dataset.digimon = '마왕몬';
                        const mawangImgBg = document.createElement('div');
                        mawangImgBg.className = 'digimon-img-bg';
                        const mawangImg = document.createElement('img');
                        mawangImg.src = 'https://media.dsrwiki.com/dsrwiki/digimon/마왕몬/마왕몬.webp';
                        mawangImg.alt = '마왕몬';
                        mawangImgBg.appendChild(mawangImg);
                        const mawangSpan = document.createElement('span');
                        mawangSpan.textContent = tr('마왕몬');
                        mawangButton.appendChild(mawangImgBg);
                        mawangButton.appendChild(mawangSpan);
                        mawangButton.addEventListener('click', () => {
                            const prevSelected = document.querySelector('.digimon-button.selected');
                            if (prevSelected) prevSelected.classList.remove('selected');
                            mawangButton.classList.add('selected');
                            selectedDigimon = '마왕몬';
                            showMapAndMarker(selectedDetector, selectedDigimon);
                            showDigimonInfo(selectedDetector, selectedDigimon);
                        });
                        digimonGrid.appendChild(mawangButton);
                    }
                }

                // 레이브몬 선택 시 레이브몬:버스트모드 버튼 추가
                if (digimon === '레이브몬' && detector === '레이브몬 탐지기') {
                    // 이미 레이브몬:버스트모드 버튼이 있는지 확인
                    const existingMawangButton = document.querySelector('.digimon-button[data-digimon="레이브몬:버스트모드"]');
                    if (!existingMawangButton) {
                        const mawangButton = document.createElement('button');
                        mawangButton.className = 'digimon-button';
                        mawangButton.dataset.digimon = '레이브몬:버스트모드';
                        const mawangImgBg = document.createElement('div');
                        mawangImgBg.className = 'digimon-img-bg';
                        const mawangImg = document.createElement('img');
                        mawangImg.src = 'https://media.dsrwiki.com/dsrwiki/digimon/레이브몬_버스트모드/레이브몬_버스트모드.webp';
                        mawangImg.alt = '레이브몬:버스트모드';
                        mawangImgBg.appendChild(mawangImg);
                        const mawangSpan = document.createElement('span');
                        mawangSpan.textContent = tr('레이브몬:버스트모드');
                        mawangButton.appendChild(mawangImgBg);
                        mawangButton.appendChild(mawangSpan);
                        mawangButton.addEventListener('click', () => {
                            const prevSelected = document.querySelector('.digimon-button.selected');
                            if (prevSelected) prevSelected.classList.remove('selected');
                            mawangButton.classList.add('selected');
                            selectedDigimon = '레이브몬:버스트모드';
                            showMapAndMarker(selectedDetector, selectedDigimon);
                            showDigimonInfo(selectedDetector, selectedDigimon);
                        });
                        digimonGrid.appendChild(mawangButton);
                    }
                }

                // 반쵸레오몬 선택 시 반쵸레오몬:버스트모드 버튼 추가
                if (digimon === '반쵸레오몬' && detector === '반쵸레오몬 탐지기') {
                    // 이미 반쵸레오몬:버스트모드 버튼이 있는지 확인
                    const existingMawangButton = document.querySelector('.digimon-button[data-digimon="반쵸레오몬:버스트모드"]');
                    if (!existingMawangButton) {
                        const mawangButton = document.createElement('button');
                        mawangButton.className = 'digimon-button';
                        mawangButton.dataset.digimon = '반쵸레오몬:버스트모드';
                        const mawangImgBg = document.createElement('div');
                        mawangImgBg.className = 'digimon-img-bg';
                        const mawangImg = document.createElement('img');
                        mawangImg.src = 'https://media.dsrwiki.com/dsrwiki/digimon/반쵸레오몬_버스트모드/반쵸레오몬_버스트모드.webp';
                        mawangImg.alt = '반쵸레오몬:버스트모드';
                        mawangImgBg.appendChild(mawangImg);
                        const mawangSpan = document.createElement('span');
                        mawangSpan.textContent = tr('반쵸레오몬:버스트모드');
                        mawangButton.appendChild(mawangImgBg);
                        mawangButton.appendChild(mawangSpan);
                        mawangButton.addEventListener('click', () => {
                            const prevSelected = document.querySelector('.digimon-button.selected');
                            if (prevSelected) prevSelected.classList.remove('selected');
                            mawangButton.classList.add('selected');
                            selectedDigimon = '반쵸레오몬:버스트모드';
                            showMapAndMarker(selectedDetector, selectedDigimon);
                            showDigimonInfo(selectedDetector, selectedDigimon);
                        });
                        digimonGrid.appendChild(mawangButton);
                    }
                }

                // 트리케라몬 선택 시 청룡몬 버튼 추가
                if (digimon === '트리케라몬' && detector === '계곡 탐지기') {
                    // 이미 청룡몬 버튼이 있는지 확인
                    const existingMawangButton = document.querySelector('.digimon-button[data-digimon="청룡몬"]');
                    if (!existingMawangButton) {
                        const mawangButton = document.createElement('button');
                        mawangButton.className = 'digimon-button';
                        mawangButton.dataset.digimon = '청룡몬';
                        const mawangImgBg = document.createElement('div');
                        mawangImgBg.className = 'digimon-img-bg';
                        const mawangImg = document.createElement('img');
                        mawangImg.src = 'https://media.dsrwiki.com/dsrwiki/digimon/청룡몬/청룡몬.webp';
                        mawangImg.alt = '청룡몬';
                        mawangImgBg.appendChild(mawangImg);
                        const mawangSpan = document.createElement('span');
                        mawangSpan.textContent = tr('청룡몬');
                        mawangButton.appendChild(mawangImgBg);
                        mawangButton.appendChild(mawangSpan);
                        mawangButton.addEventListener('click', () => {
                            const prevSelected = document.querySelector('.digimon-button.selected');
                            if (prevSelected) prevSelected.classList.remove('selected');
                            mawangButton.classList.add('selected');
                            selectedDigimon = '청룡몬';
                            showMapAndMarker(selectedDetector, selectedDigimon);
                            showDigimonInfo(selectedDetector, selectedDigimon);
                        });
                        digimonGrid.appendChild(mawangButton);
                    }
                }

                // 히포그리포몬 선택 시 주작몬 버튼 추가
                if (digimon === '히포그리포몬' && detector === '현실 세계 B형 탐지기') {
                    // 이미 주작몬 버튼이 있는지 확인
                    const existingMawangButton = document.querySelector('.digimon-button[data-digimon="주작몬"]');
                    if (!existingMawangButton) {
                        const mawangButton = document.createElement('button');
                        mawangButton.className = 'digimon-button';
                        mawangButton.dataset.digimon = '주작몬';
                        const mawangImgBg = document.createElement('div');
                        mawangImgBg.className = 'digimon-img-bg';
                        const mawangImg = document.createElement('img');
                        mawangImg.src = 'https://media.dsrwiki.com/dsrwiki/digimon/주작몬/주작몬.webp';
                        mawangImg.alt = '주작몬';
                        mawangImgBg.appendChild(mawangImg);
                        const mawangSpan = document.createElement('span');
                        mawangSpan.textContent = tr('주작몬');
                        mawangButton.appendChild(mawangImgBg);
                        mawangButton.appendChild(mawangSpan);
                        mawangButton.addEventListener('click', () => {
                            const prevSelected = document.querySelector('.digimon-button.selected');
                            if (prevSelected) prevSelected.classList.remove('selected');
                            mawangButton.classList.add('selected');
                            selectedDigimon = '주작몬';
                            showMapAndMarker(selectedDetector, selectedDigimon);
                            showDigimonInfo(selectedDetector, selectedDigimon);
                        });
                        digimonGrid.appendChild(mawangButton);
                    }
                }

                // 매드레오몬 선택 시 로더레오몬 버튼 추가
                if (digimon === '매드레오몬' && detector === '특수 탐지기') {
                    // 이미 로더레오몬 버튼이 있는지 확인
                    const existingLoaderButton = document.querySelector('.digimon-button[data-digimon="로더레오몬"]');
                    if (!existingLoaderButton) {
                        const loaderButton = document.createElement('button');
                        loaderButton.className = 'digimon-button';
                        loaderButton.dataset.digimon = '로더레오몬';
                        const loaderImgBg = document.createElement('div');
                        loaderImgBg.className = 'digimon-img-bg';
                        const loaderImg = document.createElement('img');
                        loaderImg.src = 'https://media.dsrwiki.com/dsrwiki/digimon/로더레오몬/로더레오몬.webp';
                        loaderImg.alt = '로더레오몬';
                        loaderImgBg.appendChild(loaderImg);
                        const loaderSpan = document.createElement('span');
                        loaderSpan.textContent = tr('로더레오몬');
                        loaderButton.appendChild(loaderImgBg);
                        loaderButton.appendChild(loaderSpan);
                        loaderButton.addEventListener('click', () => {
                            const prevSelected = document.querySelector('.digimon-button.selected');
                            if (prevSelected) prevSelected.classList.remove('selected');
                            loaderButton.classList.add('selected');
                            selectedDigimon = '로더레오몬';
                            showMapAndMarker(selectedDetector, selectedDigimon);
                            showDigimonInfo(selectedDetector, selectedDigimon);
                        });
                        digimonGrid.appendChild(loaderButton);
                    }
                }

                // 로더레오몬 선택 시 백호몬 버튼 추가 (로더레오몬 탐지기)
                if (digimon === '로더레오몬' && detector === '로더레오몬 탐지기') {
                    const existingBaekhoButton = document.querySelector('.digimon-button[data-digimon="백호몬"]');
                    if (!existingBaekhoButton) {
                        const baekhoButton = document.createElement('button');
                        baekhoButton.className = 'digimon-button';
                        baekhoButton.dataset.digimon = '백호몬';
                        const baekhoImgBg = document.createElement('div');
                        baekhoImgBg.className = 'digimon-img-bg';
                        const baekhoImg = document.createElement('img');
                        baekhoImg.src = 'https://media.dsrwiki.com/dsrwiki/digimon/백호몬/백호몬.webp';
                        baekhoImg.alt = '백호몬';
                        baekhoImgBg.appendChild(baekhoImg);
                        const baekhoSpan = document.createElement('span');
                        baekhoSpan.textContent = tr('백호몬');
                        baekhoButton.appendChild(baekhoImgBg);
                        baekhoButton.appendChild(baekhoSpan);
                        baekhoButton.addEventListener('click', () => {
                            const prevSelected = document.querySelector('.digimon-button.selected');
                            if (prevSelected) prevSelected.classList.remove('selected');
                            baekhoButton.classList.add('selected');
                            selectedDigimon = '백호몬';
                            showMapAndMarker(selectedDetector, selectedDigimon);
                            showDigimonInfo(selectedDetector, selectedDigimon);
                        });
                        digimonGrid.appendChild(baekhoButton);
                    }
                }

                // 오로치몬 선택 시 현무몬 버튼 추가
                if (digimon === '오로치몬' && detector === '신형 탐지기') {
                    const existingBaekhoButton = document.querySelector('.digimon-button[data-digimon="현무몬"]');
                    if (!existingBaekhoButton) {
                        const baekhoButton = document.createElement('button');
                        baekhoButton.className = 'digimon-button';
                        baekhoButton.dataset.digimon = '현무몬';
                        const baekhoImgBg = document.createElement('div');
                        baekhoImgBg.className = 'digimon-img-bg';
                        const baekhoImg = document.createElement('img');
                        baekhoImg.src = 'https://media.dsrwiki.com/dsrwiki/digimon/현무몬/현무몬.webp';
                        baekhoImg.alt = '현무몬';
                        baekhoImgBg.appendChild(baekhoImg);
                        const baekhoSpan = document.createElement('span');
                        baekhoSpan.textContent = tr('현무몬');
                        baekhoButton.appendChild(baekhoImgBg);
                        baekhoButton.appendChild(baekhoSpan);
                        baekhoButton.addEventListener('click', () => {
                            const prevSelected = document.querySelector('.digimon-button.selected');
                            if (prevSelected) prevSelected.classList.remove('selected');
                            baekhoButton.classList.add('selected');
                            selectedDigimon = '현무몬';
                            showMapAndMarker(selectedDetector, selectedDigimon);
                            showDigimonInfo(selectedDetector, selectedDigimon);
                        });
                        digimonGrid.appendChild(baekhoButton);
                    }
                }
            });
            digimonGrid.appendChild(button);
        }
    });

    // 변조된 베놈묘티스몬 탐지기의 경우 베놈묘티스몬 버튼만 표시
    if (detector === '변조된 베놈묘티스몬 탐지기') {
        const venomButton = document.createElement('button');
        venomButton.className = 'digimon-button';
        venomButton.dataset.digimon = '베놈묘티스몬';
        const venomImgBg = document.createElement('div');
        venomImgBg.className = 'digimon-img-bg';
        const venomImg = document.createElement('img');
        venomImg.src = 'https://media.dsrwiki.com/dsrwiki/digimon/베놈묘티스몬/베놈묘티스몬.webp';
        venomImg.alt = '베놈묘티스몬';
        venomImgBg.appendChild(venomImg);
        const venomSpan = document.createElement('span');
        venomSpan.textContent = tr('베놈묘티스몬');
        venomButton.appendChild(venomImgBg);
        venomButton.appendChild(venomSpan);
        venomButton.addEventListener('click', () => {
            const prevSelected = document.querySelector('.digimon-button.selected');
            if (prevSelected) prevSelected.classList.remove('selected');
            venomButton.classList.add('selected');
            selectedDigimon = '베놈묘티스몬';
            showMapAndMarker(selectedDetector, selectedDigimon);
            showDigimonInfo(selectedDetector, selectedDigimon);

            // 베놈묘티스몬 선택 시 베리얼묘티스몬 버튼 추가
            const existingVileButton = document.querySelector('.digimon-button[data-digimon="베리얼묘티스몬"]');
            if (!existingVileButton) {
                const vileButton = document.createElement('button');
                vileButton.className = 'digimon-button';
                vileButton.dataset.digimon = '베리얼묘티스몬';
                const vileImgBg = document.createElement('div');
                vileImgBg.className = 'digimon-img-bg';
                const vileImg = document.createElement('img');
                vileImg.src = 'https://media.dsrwiki.com/dsrwiki/digimon/베리얼묘티스몬/베리얼묘티스몬.webp';
                vileImg.alt = '베리얼묘티스몬';
                vileImgBg.appendChild(vileImg);
                const vileSpan = document.createElement('span');
                vileSpan.textContent = tr('베리얼묘티스몬');
                vileButton.appendChild(vileImgBg);
                vileButton.appendChild(vileSpan);
                vileButton.addEventListener('click', () => {
                    const prevSelected = document.querySelector('.digimon-button.selected');
                    if (prevSelected) prevSelected.classList.remove('selected');
                    vileButton.classList.add('selected');
                    selectedDigimon = '베리얼묘티스몬';
                    showMapAndMarker(selectedDetector, selectedDigimon);
                    showDigimonInfo(selectedDetector, selectedDigimon);
                });
                digimonGrid.appendChild(vileButton);
            }
        });
        digimonGrid.appendChild(venomButton);
    }
}

// 기본 형태를 선택한 뒤 진화 형태도 조회할 수 있도록 버튼 추가
function appendDetectorEvolutionButton(detector, digimon) {
    const evolution = detectorEvolutions[detector];
    if (!evolution || evolution.from !== digimon) return;
    const grid = document.getElementById('digimonGrid');
    if (!detectorData[detector]['악역 디지몬'][evolution.to] ||
        Array.from(grid.children).some(button => button.dataset.digimon === evolution.to)) return;
    const button = document.createElement('button');
    button.className = 'digimon-button';
    button.dataset.digimon = evolution.to;
    const imageName = evolution.to.replace(/:/g, '_');
    const imageBg = document.createElement('div');
    imageBg.className = 'digimon-img-bg';
    const img = document.createElement('img');
    img.src = `https://media.dsrwiki.com/dsrwiki/digimon/${imageName}/${imageName}.webp`;
    img.alt = evolution.to;
    imageBg.appendChild(img);
    const label = document.createElement('span');
    label.textContent = tr(evolution.to);
    button.append(imageBg, label);
    button.addEventListener('click', () => {
        grid.querySelector('.selected')?.classList.remove('selected');
        button.classList.add('selected');
        selectedDigimon = evolution.to;
        showMapAndMarker(detector, selectedDigimon);
        showDigimonInfo(detector, selectedDigimon);
    });
    grid.appendChild(button);
}

// 마커 좌표는 400×400 기준. 맵 칸은 CSS에서 항상 정사각형이라(화면이 좁으면 같이 줄어듦)
// 칸 크기에 대한 % 로 두면 화면 폭과 상관없이 맵 위 같은 자리에 표시됩니다.
const MARKER_COORD_BASE = 400;
let currentMarkerCoords = null;
function positionMarker() {
    const marker = document.getElementById('digimonMarker');
    if (!currentMarkerCoords || !marker) return;
    marker.style.left = `${(currentMarkerCoords.x / MARKER_COORD_BASE) * 100}%`;
    marker.style.top = `${(currentMarkerCoords.y / MARKER_COORD_BASE) * 100}%`;
}

// 맵과 디지몬 마커 표시
function showMapAndMarker(detector, digimon) {
    const digimonData = detectorData[detector]['악역 디지몬'][digimon];
    let mapName = digimonData.map.replace(/\s+/g, '');
    if (detector.replace(/\s/g, '') === '변조된스파이럴탐지기' && digimon === '아포카리몬' && mapName === '???') {
        mapName = 'ApocalymonArea';
    }
    // 맵 이미지 설정
    const mapImage = document.getElementById('mapImage');
    mapImage.src = `https://media.dsrwiki.com/dsrwiki/map/${mapName}.webp`;
    // 디지몬 마커 설정
    const marker = document.getElementById('digimonMarker');
    const coordinates = digimonData.coordinates;
    const hasCoordinates = coordinates && [coordinates.x, coordinates.y].every(value =>
        value !== null && value !== undefined && String(value).trim() !== '' && Number.isFinite(Number(value))
    );
    document.getElementById('mapContainer').classList.remove('hidden');
    if (!hasCoordinates) {
        currentMarkerCoords = null;
        marker.classList.add('hidden');
        marker.style.left = '';
        marker.style.top = '';
        return;
    }
    const markerImg = marker.querySelector('img');
    const digimonImageName = digimon.replace(':', '_');
    markerImg.src = `https://media.dsrwiki.com/dsrwiki/digimon/${digimonImageName}/${digimonImageName}.webp`;

    // 좌표(400 기준)를 실제로 그려진 맵 위치에 맞춰 배치
    currentMarkerCoords = { x: Number(coordinates.x), y: Number(coordinates.y) };
    positionMarker();
    // 기존 transform 클래스 제거
    marker.classList.remove('-translate-x-1/2', '-translate-y-1/2');
    // 환경에 상관없이 transform을 항상 동일하게 적용
    marker.style.transform = 'translate(-50%, -50%)';
    marker.classList.remove('hidden');
    document.getElementById('mapContainer').classList.remove('hidden');
}

// 카드 하단에 스킬 테이블 추가
async function showDigimonSkills(digimon) {
    // digimon.json에서 스킬 정보 가져오기
    const digimonInfo = digimonGlobalData[digimon];

    if (!digimonInfo || !digimonInfo.skills) {
        return '';
    }

    const digimonImageName = digimon.replace(':', '_');
    const skillRows = digimonInfo.skills.map((skillData, idx) => {
        return {
            img: `https://media.dsrwiki.com/dsrwiki/digimon/${digimonImageName}/skill${idx + 1}.webp`,
            name: skillData.name,
            attribute: skillData.attribute,
            detail1: skillData.range,
            detail2: skillData.target_count,
            hit: skillData.hits,
            detail3: skillData.effect || '',
            cooldown: skillData.additionalTurn
        };
    });

    if (skillRows.length > 0) {
        const skillsHtml = skillRows.map(skill => `
            <div class="skill-row">
                <img loading="lazy" src="${skill.img}" class="skill-image" alt="${skill.name}">
                <div class="skill-info">
                    <div class="skill-header">
                        <span class="skill-name">${tr(skill.name)}</span>
                        <span class="skill-attribute"><img loading="lazy" src="https://media.dsrwiki.com/dsrwiki/${skill.attribute}.webp" alt="${skill.attribute}"></span>
                    </div>
                    <div class="skill-details">
                        <span class="skill-detail-badge ${skill.detail1 === '원거리' ? 'badge-green' : 'badge-red'}">${term(skill.detail1) || t('정보 없음', 'No info')}</span>
                        <span class="skill-detail-badge badge-red">${term(skill.detail2) || t('정보 없음', 'No info')}</span>
                        <span class="skill-detail-badge badge-green">${isNaN(skill.hit) ? (term(skill.hit) || t('정보 없음', 'No info')) : t(`${skill.hit}타`, `${skill.hit} Hit${skill.hit == 1 ? '' : 's'}`)}</span>
                        ${skill.detail3 ? `<span class="skill-detail-badge badge-red">${tr(skill.detail3)}</span>` : ''}
                        ${skill.cooldown ? `<span class="skill-detail-badge badge-grey">${t(`추가 시전 턴 : ${skill.cooldown}턴`, `Extra cast turns: ${skill.cooldown}`)}</span>` : ''}
                    </div>
                </div>
            </div>
        `).join('');
        return `<div class="skill-container">${skillsHtml}</div>`;
    }
    return '';
}

// 디지몬 정보 카드 표시
async function showDigimonInfo(detector, digimon) {
    const data = detectorData[detector]['악역 디지몬'][digimon];
    const digimonInfo = digimonGlobalData[digimon] || {};

    const type = digimonInfo.type || data.type;
    // digimon.json strong/weak to string format "Attr,Effect"
    const strongStr = digimonInfo.strengths ? `${digimonInfo.strengths.attribute},${digimonInfo.strengths.effect}` : data.strong;
    const weakStr = digimonInfo.weaknesses ? `${digimonInfo.weaknesses.attribute},${digimonInfo.weaknesses.effect}` : data.weak;

    let typeIcon = '';
    if (type) {
        typeIcon = `<span class="type-icon-wrapper">
            <img loading="lazy" src="https://media.dsrwiki.com/dsrwiki/${type}.webp" alt="${type}" class="type-icon-img">
        </span>`;
    }
    const strongBadges = strongStr ? strongStr.split(',').map((s, i) => {
        const value = s.trim();
        if (i === 0) {
            return `<span class="attr-badge-icon bg-strong">
                <img loading="lazy" src="https://media.dsrwiki.com/dsrwiki/${value}.webp" alt="${value}" class="attr-badge-inner-img">
            </span>`;
        } else {
            return `<span class="attr-text-span">${term(value)}</span>`;
        }
    }).join('') : '';
    const weakBadges = weakStr ? weakStr.split(',').map((s, i) => {
        const value = s.trim();
        if (i === 0) {
            return `<span class="attr-badge-icon bg-weak">
                <img loading="lazy" src="https://media.dsrwiki.com/dsrwiki/${value}.webp" alt="${value}" class="attr-badge-inner-img">
            </span>`;
        } else {
            return `<span class="attr-text-span">${term(value)}</span>`;
        }
    }).join('') : '';
    const skillTable = await showDigimonSkills(digimon);
    const digimonImageName = digimon.replace(':', '_');
    document.getElementById('digimonInfoCard').innerHTML = `
      <div class="bg-white rounded-lg shadow p-4 w-full h-full flex flex-col">
        <div class="flex items-center gap-2 mb-2">
          <div class="digimon-card-image-box">
            <img loading="lazy" src="https://media.dsrwiki.com/dsrwiki/digimon/${digimonImageName}/${digimonImageName}.webp" alt="${digimon}" class="w-16 h-16 object-contain">
          </div>
          <span class="font-bold text-lg">${tr(digimon)}</span>
        </div>
        <div class="text-sm text-gray-700 space-y-3 mb-4">
          ${data.level ? `<div class="digimon-info-text"><b>${t('레벨', 'Level')} :</b> ${data.level}</div>` : ''}
          ${data.HP ? `<div class="digimon-info-text"><b>HP :</b> ${data.HP}</div>` : ''}
          ${type ? `<div class="digimon-info-flex"><b>${t('타입', 'Type')} :</b> ${typeIcon}</div>` : ''}
          ${strongStr ? `<div class="digimon-info-flex">${t('강점', 'Strength')} : ${strongBadges}</div>` : ''}
          ${weakStr ? `<div class="digimon-info-flex">${t('약점', 'Weakness')} : ${weakBadges}</div>` : ''}
        </div>
        <div class="flex-1 overflow-y-auto">
          ${skillTable}
        </div>
      </div>
    `;
    document.getElementById('digimonInfoCard').classList.remove('hidden');

    // 기믹과 아이템 정보 카드 표시
    showDigimonMechanicInfo(detector, digimon);
}

// 기믹과 아이템 정보 카드 표시
function showDigimonMechanicInfo(detector, digimon) {
    const detectorInfo = detectorData[detector];
    const data = detectorInfo['악역 디지몬'][digimon];

    // 아이템 정보 HTML 생성 (이름별로 거래상태/드롭타입 병합)
    const itemMap = {};
    if (data.item) {
        data.item.forEach(item => {
            const [name, tradeStatus, dropType] = item.split(',');
            if (!itemMap[name]) {
                itemMap[name] = { tradeStatus: new Set(), dropType: new Set(), raw: item };
            }
            itemMap[name].tradeStatus.add(tradeStatus.trim());
            itemMap[name].dropType.add(dropType.trim());
        });
    }

    const itemHtml = Object.entries(itemMap).length > 0 ? Object.entries(itemMap).map(([name, info]) => {
        let imageName;
        if (name.includes('Data : ')) {
            imageName = name.replace(/\s/g, '').replace(':', '');
        } else {
            imageName = name.trim();
        }
        // 지역 균열 상자는 아이콘이 모두 같고, 불완전한 균열 데이터 상자만 다름
        const finalImageName = imageName.includes('균열 데이터 상자') && !imageName.startsWith('불완전한') ? '균열 데이터 상자' : imageName;
        const imagePath = `https://media.dsrwiki.com/dsrwiki/item/${finalImageName}.webp`;
        const details = detectorInfo.itemDetails?.[name.trim()];
        const quantityText = details ? ` × ${details.count}` : '';
        const probabilityBadge = details
            ? `<span class="drop-type-badge badge-green">${details.probability}%</span>`
            : '';
        // 거래상태 뱃지들
        const tradeBadges = Array.from(info.tradeStatus).map(status =>
            `<span class="trade-status-badge ${status === '거래가능' ? 'badge-green' : 'badge-red'}">${status === '거래가능' ? t(status, 'Tradable') : t(status, 'Untradable')}</span>`
        ).join('');
        // 드롭타입 뱃지들
        const dropBadges = Array.from(info.dropType).map(type =>
            `<span class="drop-type-badge ${type === '확률' ? 'badge-green' : 'badge-red'}">${type === '확률' ? t(type, 'Chance') : t(type, 'Guaranteed')}</span>`
        ).join('');

        // 구성품 툴팁 처리
        const itemsList = detectorData[name]?.items || {};
        const tooltipContent = Object.entries(itemsList)
            .map(([itemName, itemData]) => {
                const cleanName = itemName.replace(/\s*x\s*\d+$/, '').replace(/\s*x\s*\d+/g, '').trim();
                const imagePath = `https://media.dsrwiki.com/dsrwiki/item/${cleanName.replace(/%/g, '^')}.webp`;
                const tradeStatusText = itemData.tradeStatus === '거래가능' ? t('(거래가능)', '(Tradable)') : t('(거래불가)', '(Untradable)');
                const tradeStatusColor = itemData.tradeStatus === '거래가능' ? 'text-green' : 'text-red';
                return `
                    <div class="item-list-row">
                        <img loading="lazy" src="${imagePath}" 
                            class="item-list-img"
                            onerror="this.onerror=null; this.src='https://media.dsrwiki.com/dsrwiki/item/default.webp';">
                        <span class="${tradeStatusColor}">${tradeStatusText}</span>
                        <span>${tr(itemName)}</span>
                    </div>`;
            })
            .join('');
        const extraInfo = Object.keys(itemsList).length > 0
            ? `<span class="extra-info-badge badge-yellow">
                ${t('구성품 확인', 'Contents')}
                <div class="custom-tooltip custom-tooltip-popup">
                    ${tooltipContent}
                </div>
            </span>`
            : '';
        return `
            <div class="mechanic-item-row">
                <img loading="lazy" src="${imagePath}" alt="${name.trim()}" class="mechanic-item-img">
                <span class="mechanic-item-name">${tr(name.trim())}${quantityText}</span>
                ${tradeBadges}
                ${dropBadges}
                ${probabilityBadge}
                ${extraInfo}
            </div>`;
    }).join('') : `<div style="color: black; font-size: 14px;">${t('정보 없음', 'No info')}</div>`;

    document.getElementById('digimonMechanicCard').innerHTML = `
        <div class="bg-white rounded-lg shadow p-4 w-full h-full flex flex-col">
            ${detectorInfo.acquisition ? `
                <div class="mb-4">
                    <h3 class="mechanic-section-title">${t('획득 방법', 'How to Obtain')}</h3>
                    <div class="text-sm text-gray-700">${tr(detectorInfo.acquisition)}</div>
                </div>
            ` : ''}
            ${data.gimmick ? `
                <div class="mb-4">
                    <h3 class="mechanic-section-title">
                        <img loading="lazy" src="https://media.dsrwiki.com/dsrwiki/title.webp" alt="title" class="title-icon">
                        ${t('패턴', 'Pattern')}
                    </h3>
                    <div class="text-sm text-gray-700" style="font-weight: bold;">
                        ${gimmickEn(data.gimmick)}
                    </div>
                </div>
            ` : ''}
            <div>
                <h3 class="mechanic-section-title">
                    <img loading="lazy" src="https://media.dsrwiki.com/dsrwiki/title.webp" alt="title" class="title-icon">
                    ${t('드롭 아이템', 'Drop Items')}
                </h3>
                ${detectorInfo.rewardNotes?.length ? `
                    <div class="mb-4 text-sm text-gray-700 space-y-1">
                        ${detectorInfo.rewardNotes.map(note => `<p>${tr(note)}</p>`).join('')}
                    </div>
                ` : ''}
                <div class="overflow-x-auto md:overflow-x-visible space-y-1 whitespace-nowrap">

                    ${itemHtml}
                </div>
            </div>
        </div>
    `;
    const card = document.getElementById('digimonMechanicCard');
    // 구성품 확인: 마우스를 올리면 툴팁 (모듈 안 함수라 onmouseover="..." 로는 못 부름)
    card.querySelectorAll('.extra-info-badge').forEach((badge) => {
        badge.addEventListener('mouseenter', () => showTooltip(badge));
        badge.addEventListener('mouseleave', () => hideTooltip(badge));
    });
    card.classList.remove('hidden');
}

// 툴팁 표시 함수
function showTooltip(element) {
    const tooltip = element.querySelector('.custom-tooltip');
    if (window.innerWidth <= 768) {
        tooltip.style.position = 'fixed';
        tooltip.style.top = '50%';
        tooltip.style.left = '50%';
        tooltip.style.transform = 'translate(-50%, -50%)';
        tooltip.style.marginLeft = '0';
    } else {
        tooltip.style.position = 'absolute';
        tooltip.style.top = '50%';
        tooltip.style.left = '100%';
        tooltip.style.right = 'auto';
        tooltip.style.transform = 'translateY(-50%)';
        tooltip.style.marginLeft = '10px';
        tooltip.style.marginRight = '0';
    }
    tooltip.style.display = 'block';
    // 오른쪽에 자리가 없으면 배지 왼쪽에 엶
    if (window.innerWidth > 768 && tooltip.getBoundingClientRect().right > document.documentElement.clientWidth - 8) {
        tooltip.style.left = 'auto';
        tooltip.style.right = '100%';
        tooltip.style.marginLeft = '0';
        tooltip.style.marginRight = '10px';
    }
}

// 툴팁 숨김 함수
function hideTooltip(element) {
    const tooltip = element.querySelector('.custom-tooltip');
    tooltip.style.display = 'none';
}
}
