# 오늘의 핏 | TODAY'S FIT

**오늘의 핏, 내가 고쳐 입는 의복**은 TPO·날씨·활동 조건을 해석하고 자작 의상으로 재설계하는 데이터 기반 패션 코디네이션 수업입니다. 서울디자인고등학교 패션디자인과 2학년 의상디자인 전공심화동아리를 대상으로 50분씩 3차시 동안 진행합니다. 패션 디자인의 기초, 패션 코디네이션, 패션 드로잉 및 고등학교 미술 표현 영역과 연계합니다.

핵심 탐구 질문은 **발표복의 단정한 인상을 유지하면서 오래 걷기 편하게 하려면, 무엇을 바꾸고 무엇을 유지해야 할까?**입니다. 최종 산출물은 개인 스타일 제안 보드입니다.

## 수업에서 사용하기

발표에서는 홈의 **프로젝트 데모 체험하기**로 시작합니다. 가상의 작품전 의뢰와 첫 코디, CLO 재킷 예시, 동료 피드백이 준비되어 있습니다. 추천 생성, 10분·60분 비교, 재킷 교체와 수정 이유 입력은 직접 진행하고, 최종 보드에는 가상 데이터 표시가 인쇄됩니다. 데모는 로그인 없이 작동하며 입력과 이미지가 현재 탭의 메모리에만 남습니다. **데모 종료**로 일반 학습에 돌아가고, 새로고침하면 예시 상태에서 다시 시작합니다.

| 차시 | 학습 활동 | 화면 |
| --- | --- | --- |
| 1 · 50분 | 의뢰인의 발표 인상과 이동 편의를 구분하고, 첫 코디와 사전 예측 기록 | HOME, DESIGN BRIEF, MY FIRST FIT |
| 2 · 50분 | 수업용 날씨와 착용 조건 입력, 세 가지 룩 확인, 동일 룩의 10분/60분 비교와 관찰·해석 기록 | FIT RECOMMENDATION, FIT LAB |
| 3 · 50분 | 자작 의상을 품목 카드로 배치하고 근거 설명, 동료 피드백, 60초 발표 및 최종 성찰 | MY DESIGN STUDIO, DESIGN REVIEW, MY STYLE BOARD |

- 학습자 코드 또는 별명으로 진행합니다. 입력은 자동 저장되며 단계의 저장 버튼으로 완료를 표시합니다. 최초 디자인과 사전 예측을 저장한 뒤 추천을 확인할 수 있습니다. 착용하지 않는 품목에는 ‘없음’을 적습니다.
- FIT LAB의 **기본 실험 10분 / 60분**을 누르면 기본 비교를 복원합니다. 기본 모드는 TPO·날씨·활동·핏·색상 수업값을 A/B에 공유하고 걷는 시간만 편집합니다. 확장 실험에서 다른 조건을 바꾸면 어떤 변수가 달라졌는지 경고합니다.
- 실험 저장에는 사전 예측, 저장 당시 시스템 추천과 근거, 관찰 사실, 개인 해석이 구분되어 남습니다. 이전 저장 형식의 추천은 현재 규칙으로 복원되며 이력에 표시됩니다.
- 작품 라이브러리는 JPG, PNG, WebP를 파일당 3MiB까지 받습니다. 데모와 로컬 테스트에서의 한도는 5MiB입니다. 최초 코디, 자작 작품, 수정 후 코디와 피드백 응답에 이미지를 첨부할 수 있습니다.
- 최종 보드는 마지막 통제 실험의 A/B 조건, 추천 근거와 학생 기록을 함께 가져옵니다. 여러 변수를 바꾼 탐색 기록은 비교 이력에서 열어 볼 수 있습니다. 보완 중인 결과도 초안으로 저장할 수 있습니다.
- **인쇄 · PDF 저장**은 브라우저의 인쇄 대화상자를 엽니다. A4 가로를 기본으로 적용하며, 본문이나 이미지가 많아 여러 장이 나오면 인쇄 미리보기에서 분량이나 배율을 조절합니다.
- **STUDENT LOGIN**에 담당 교사가 발급한 학습자 코드와 12자리 PIN을 입력합니다. **이전 학습 이어하기**로 마지막 단계를 열고 **나의 학습 기록**에서 여러 프로젝트를 전환합니다. **선생님의 피드백**의 미확인 항목을 열고 반영 여부를 기록합니다. 교사가 수정 권한을 열면 고친 보드를 새 버전으로 제출합니다.
- **TEACHER DASHBOARD**에서 승인된 Google 교사는 담당 학급의 학생 계정, 학습 과정, 피드백, 평가, 갤러리와 CSV 내보내기를 관리합니다.

## 설치, 실행, 검증

Node.js 24와 npm을 사용합니다. Windows에서 PowerShell 실행 정책으로 `npm` 호출이 막히면 `npm.cmd`를 사용합니다.

```sh
npm ci
npm run dev
npm test
npm run build
npm run build:functions
npm run preview
```

Chrome 또는 Edge로 로컬 학습 흐름을 점검하려면 첫 PowerShell에서 로컬 전용 모드로 개발 서버를 열고 두 번째 PowerShell에서 브라우저 테스트를 실행합니다. 다른 설치 경로는 `CHROME_PATH`로 지정할 수 있습니다. 테스트는 임시 브라우저 프로필에서 실행합니다.

```powershell
$env:VITE_TODAYS_FIT_GOOGLE_AUTH = 'false'
npm.cmd run dev -- --mode local-test --host 127.0.0.1 --port 4177 --strictPort
```

```powershell
npm.cmd run test:browser -- http://127.0.0.1:4177/
```

두 번째 주소로 Firebase 웹 설정이 포함된 일반 빌드의 미리보기 주소 `http://127.0.0.1:4178/`을 주면 학생·교사 로그인 화면과 미인증 차단을 함께 확인합니다. 일반 모드는 홈·수업 안내·데모를 로그인 없이 제공합니다. 실제 학습에는 Auth와 서버 함수가 필요합니다. `local-test`는 루프백 접속 테스트에만 사용합니다.

### Firebase 통합 검증

Node.js 24와 Java 21 이상에서 에뮬레이터를 실행합니다. Windows에 Java가 없다면 Microsoft OpenJDK 21을 설치하고 새 PowerShell에서 `java -version`을 확인합니다. ZIP을 사용하는 경우 압축을 푼 JDK 디렉터리를 `JAVA_HOME`으로 지정하고 해당 `bin`을 `Path` 앞에 추가합니다. 테스트 프로젝트 ID `demo-todays-fit`은 운영 Firebase와 분리됩니다. [OpenJDK 21 다운로드](https://learn.microsoft.com/en-us/java/openjdk/download-major-urls) · [Firebase Emulator Suite](https://firebase.google.com/docs/emulator-suite/install_and_configure)

```powershell
npm.cmd exec --yes --package firebase-tools -- firebase emulators:start --project demo-todays-fit --config firebase.lms-emulator.json --only auth,firestore
```

별도 터미널에서 서버 함수·보안 규칙 테스트를 실행합니다.

```powershell
$env:FIREBASE_AUTH_EMULATOR_HOST = '127.0.0.1:9099'
$env:FIRESTORE_EMULATOR_HOST = '127.0.0.1:8080'
Remove-Item Env:FIREBASE_STORAGE_EMULATOR_HOST -ErrorAction SilentlyContinue
node tests/lms-emulator.mjs
```

Storage 사용 모드도 점검하려면 첫 명령을 `--only auth,firestore,storage`로 실행하고 별도 터미널에서 `$env:FIREBASE_STORAGE_EMULATOR_HOST = '127.0.0.1:9199'`를 지정한 뒤 같은 테스트를 실행합니다. 에뮬레이터를 켠 상태에서 `node tests/lms-browser-server.mjs`로 서버를 열고 브라우저 테스트의 세 번째 주소로 `http://127.0.0.1:4181/`을 지정하면 Storage 미설정 상태에서 LMS와 브라우저 이미지 보관을 확인할 수 있습니다. Google 로그인에는 에뮬레이터 계정을 사용합니다.

Netlify 배포 형식으로 검증하려면 Node.js 24에서 `npm run build:functions`를 실행하고 Netlify 패키저로 ZIP을 생성합니다. 기존 에뮬레이터를 실행한 상태에서 압축을 푼 패키지의 `___netlify-entry-point.mjs`를 테스트에 전달합니다. 테스트는 실험적 `require(ESM)` 지원이 비활성화된 별도 Node 프로세스에서 Netlify의 실제 Lambda 진입점을 호출합니다.

```powershell
npm.cmd run build:functions
npm.cmd exec --yes --package @netlify/zip-it-and-ship-it@16.6.0 -- zip-it-and-ship-it netlify/generated/functions netlify/generated/qa
Expand-Archive -LiteralPath netlify/generated/qa/fit-lms.zip -DestinationPath netlify/generated/qa/fit-lms
node tests/lms-emulator.mjs netlify/generated/qa/fit-lms/___netlify-entry-point.mjs
```

## 기존 구조와 변경 사항

- 기존 앱은 Vanilla HTML/CSS/JavaScript, Vite 다중 진입점, npm 기반이었습니다. `index.html`은 로그인, `student.html`은 활동, `teacherMonitor.html`은 관리자 화면이었습니다. 기존 학생 활동은 Firebase Auth, Firestore `studentActivities`, Storage `student-drawings`를 사용했습니다. 관리자 화면은 로그인 UID를 검사했으며 실제 데이터 접근은 운영 Firebase의 규칙 적용을 전제로 했습니다.
- 기존 OpenAI 실습은 사용자가 브라우저에 API 키를 입력해 직접 호출하는 방식이었습니다. Google Forms, Netlify 설정 파일, 서버리스 함수, 버전 관리되는 Firebase Security Rules는 발견되지 않았습니다. GitHub 원격 저장소가 설정되어 있었습니다.
- 지금도 Vite 다중 진입점과 동일한 개발·빌드 명령을 사용합니다. `student.html`은 새 학생 활동에 연결합니다. Firebase를 쓰는 환경에서 `teacherMonitor.html`은 기존 관리자에게 마음돌보기 기록 필터, 그림·대화 열람과 기존 삭제 기능을 제공합니다. 그림을 읽거나 삭제할 때 원래 제출 형식의 학생 UID와 활동 ID가 경로와 일치하는지 검사합니다. Firebase가 꺼진 환경에서는 해당 주소가 오늘의 핏 로컬 교사 데모로 이동합니다. 학생의 오늘의 핏 활동은 기존 컬렉션이나 파일을 호출하지 않습니다.
- 기존 오늘의 핏은 localStorage와 IndexedDB로 학습을 저장했고 Google 로그인을 선택적으로 사용했습니다. 이번 LMS가 연결된 일반 학습은 Firebase UID 기준으로 저장합니다. 브라우저에 있던 기존 기록은 원래 키와 데이터베이스에 남아 있습니다.
- `src/app.js`와 `src/lms/`는 기존 학습 화면에 인증, 서버 자동 저장, 교사·학생 화면을 연결합니다. `netlify/functions/fit-lms.mjs`가 서버 진입점이고 `netlify/lms/`는 계정, 프로젝트, 피드백, 평가, 이미지 전송을 담당합니다. `src/fitViews.js`, `src/recommendation.js`, `src/portfolio.js`, `src/fit.css`의 학습 화면과 인쇄 레이아웃을 재사용합니다.

## 저장과 환경변수

학생 로그인은 **방식 A**입니다. 담당 교사가 계정을 만들면 서버가 Firebase Auth UID를 학습자 코드와 연결하고 무작위 12자리 PIN을 발급합니다. PIN은 발급·재설정 시에만 표시되며 일반 학생 목록 CSV에는 포함되지 않습니다. Firestore에는 임의 솔트, 서버 비밀값을 적용한 HMAC, scrypt로 만든 검증값만 저장합니다. 로그인은 15분 동안 코드별 8회, IP별 90회로 제한합니다. 성공하면 서버가 Custom Token을 발급하고 Firebase ID 토큰으로 학습 서버에 접속합니다. 계정 비활성·활성은 Firebase Auth 상태와 Firestore 프로필을 함께 변경하며, 상태 변경이나 PIN 재설정 때 인증 버전을 변경하고 갱신 토큰을 폐기해 이전 LMS 세션을 차단합니다. [Firebase Custom Tokens](https://firebase.google.com/docs/auth/admin/create-custom-tokens)

학생 입력은 마지막 변경 1.8초 후 저장합니다. 단계 이동, 저장 버튼, 제출에서는 즉시 저장할 수 있습니다. 같은 내용은 재전송을 생략하고 서버는 바뀐 단계와 진행 상태만 씁니다. `revision` 충돌 시 쓰기를 중단하고 사용자의 확인을 받아 서버 기록을 다시 엽니다. 로그아웃하면 학생 화면과 이미지 미리보기 캐시를 초기화합니다. 브라우저 보관 방식으로 첨부한 이미지 원본은 IndexedDB에 남습니다.

| Firestore 경로 | 내용 |
| --- | --- |
| `todaysFitTeacherRoles/{uid}` | 운영자가 승인한 Google 교사의 `active`, 선택 `alias` |
| `todaysFitClasses/{classId}` | 이름, 코드 접두어, 담당 UID 배열, 학급 루브릭 |
| `todaysFitUsers/{uid}` | 학습자 코드, 별명, 학급, 학년, 선택 번호, 활성 상태, 인증 버전, 현재 프로젝트 |
| `todaysFitCredentials/{code}` · `todaysFitLoginLimits/{key}` | 서버 전용 UID 연결, 검증값과 시도 제한 |
| `todaysFitProjects/{projectId}` | 소유 UID, 학급, 현재 단계, 진행률, 상태, 저장 리비전, 제출 버전과 시각 |
| `stages/{stageId}` | 8개 단계의 입력·결과·생성 및 수정 시각. A/B 이력은 `lab`, 작품·교체 기록은 `studio`에 저장합니다. |
| `assets/{fileId}` | 비공개 Storage 경로, MIME, 크기, 업로드·참조 상태 |
| `feedback/{feedbackId}` · `edits/{editId}` | 교사 원문, 단계, 유형, 수정·재제출 요청, 읽음과 수정 이력 |
| `responses/{feedbackId}` | 학생의 읽은 내용에 대한 응답, 반영 이유, 수정 요소와 이미지 참조 |
| `submissions/{version}` | 최초 제출과 재제출마다 만드는 보드와 학습 기록 스냅샷 |
| `assessments/draft` · `assessments/current` | 비공개 평가 초안과 학생에게 공개된 평가 |
| `assessmentResults/{version}` | 공개 당시 루브릭·영역별 점수·근거·총점·만점·제출 버전을 보존하는 버전별 평가 스냅샷 |

LMS 권한은 토큰의 제공자, 교사 승인 문서, 학급의 담당 UID를 함께 확인합니다. `VITE_FIREBASE_ADMIN_UIDS`는 기존 마음돌보기 화면용입니다. Firestore Rules는 학생 본인·담당 교사 범위의 읽기를 검증합니다. 쓰기는 권한과 허용 필드를 검증하는 서버로 처리합니다. Storage의 `todays-fit/{uid}/{projectId}/works/{fileId}` 경로는 직접 조회를 차단합니다. 작품은 인증된 서버가 학생 본인과 담당 교사에게 전송하며 제출이나 응답에서 참조한 파일을 보존합니다. [Firestore Rules](https://firebase.google.com/docs/firestore/security/get-started) · [Storage Rules](https://firebase.google.com/docs/storage/security)

MY STYLE BOARD의 인쇄는 화면 보드와 분리된 A4 가로 전용 문서를 만듭니다. 기본값은 디자인 포트폴리오와 전체 학습 과정이며, 포트폴리오만 또는 공개된 평가 결과 포함을 선택할 수 있습니다. 브라우저에만 저장된 이미지는 같은 브라우저에서만 인쇄되며 다른 기기나 교사 화면에서는 대체 안내를 표시합니다. 브라우저 인쇄 창에서 PDF 저장을 선택하고 배경 그래픽을 켜면 색상 팔레트를 더 정확히 보존할 수 있습니다.

교사 DATA EXPORT는 현재 학급과 화면의 검색·상태 조건을 적용해 학생 목록, 진행 현황, 과정 평가 결과, 학생별 학습 기록, 피드백 및 반영 기록, 학급 통합 결과의 여섯 CSV를 만듭니다. 서버가 담당 학급 권한을 다시 확인하며 PIN·비밀번호·토큰은 포함하지 않습니다. CSV는 UTF-8 BOM, Asia/Seoul 시각, 여러 줄 보존, 수식 주입 차단을 적용합니다.

## Firebase 운영 설정과 Netlify 배포

현재 사용 중인 Firebase 프로젝트를 선택하고 아래 항목을 순서대로 확인합니다. `npm run dev`와 `npm run preview`는 Vite 화면을 제공합니다. 학생 PIN 검증과 교사 권한 확인까지 실행하려면 Netlify 배포 주소, 설정된 Netlify Dev 또는 위의 로컬 에뮬레이터를 사용합니다. Netlify Dev에서 함수를 호출하기 전에는 `npm run build:functions`를 실행합니다. [Netlify Dev 안내](https://docs.netlify.com/api-and-cli-guides/cli-guides/local-development/)

### 1. Authentication

1. Firebase Console의 **Authentication → 로그인 방법**에서 교사용 **Google** 제공자를 확인합니다. 꺼져 있으면 활성화하고 콘솔에 요청되는 지원 이메일을 설정합니다.
2. **Authentication → 설정 → 승인된 도메인**에 실제 접속할 Netlify 호스트를 등록합니다. 예를 들어 `https://example.netlify.app/`의 호스트 `example.netlify.app`을 입력합니다. 실제 Firebase에 연결한 로컬 팝업을 테스트하려면 그 로컬 호스트도 확인합니다.
3. 학생 로그인은 Custom Token 방식입니다. 교사가 앱에서 계정을 발급하면 Firebase Admin SDK가 `fit-…` UID로 Auth 사용자를 생성합니다. 학생용 이메일/비밀번호 제공자나 전화번호 로그인 활성화는 필요하지 않습니다. 발급 후 **Authentication → 사용자**에서 이메일 없이 생성된 UID를 확인할 수 있습니다. [Google 로그인 설정](https://firebase.google.com/docs/auth/web/google-signin) · [Custom Token 로그인](https://firebase.google.com/docs/auth/web/custom-auth) · [Admin SDK 사용자 관리](https://firebase.google.com/docs/auth/admin/manage-users)

### 2. Cloud Firestore

1. **Firestore Database → 데이터**에서 기존 `(default)` 데이터베이스를 확인합니다. 현재 서버는 기본 데이터베이스를 사용합니다. 이 프로젝트에서 Firestore를 처음 사용하는 경우에만 콘솔의 **데이터베이스 만들기**로 생성합니다.
2. 배포 후 교사가 사용할 Google 계정으로 한 번 로그인합니다. 신규 교사에게 승인 안내가 표시되면 **Authentication → 사용자**에서 해당 Google 계정의 UID를 복사합니다.
3. **Firestore Database → 데이터**에서 `todaysFitTeacherRoles` 컬렉션을 열거나 생성합니다. 문서 ID를 해당 UID와 정확히 맞추고 `active` 필드의 유형을 **boolean**, 값을 **true**로 추가합니다. 필요하면 `alias`를 문자열로 추가합니다. 교사는 앱에서 다시 로그인합니다.
4. **TEACHER DASHBOARD → STUDENT MANAGEMENT**에서 학급을 생성하고 학생 계정을 발급합니다. `studentCode,displayName` 헤더의 CSV 또는 코드·별명·학년·학생 번호 형식으로 한 번에 최대 50명을 등록할 수 있습니다. 서버는 목록 내부 중복과 기존 `todaysFitCredentials` 코드를 먼저 확인하며, 충돌이 하나라도 있으면 기존 계정을 변경하지 않고 등록을 중단합니다. `todaysFitUsers`, `todaysFitCredentials` 및 학습 기록은 앱에서 생성합니다. 공동 담당 교사를 지정할 때는 그 교사의 권한 문서도 승인한 후 해당 학급의 `teacherUids` 배열에 UID를 추가합니다.

### 3. 학생 이미지 보관

Spark에서는 `FIT_FIREBASE_STORAGE_BUCKET`을 비워 둡니다. JPG·PNG·WebP 파일(최대 3MB)은 학생 계정과 프로젝트별로 현재 브라우저에 보관됩니다. 같은 브라우저에서 다시 로그인해 미리보기, 개별 파일 다운로드, 보드 PDF 저장이 가능합니다. 다른 기기와 교사 화면에는 작품 설명, 이미지 식별자, 진행률 같은 학습 기록이 표시됩니다. 원본은 학교에서 승인한 과제 제출함이나 학교 계정의 제한 공유로 별도 제출합니다. 공용 PC에서는 파일 전달을 마친 뒤 사이트 데이터를 정리하세요. 사이트 데이터 삭제 시 브라우저에만 저장된 이미지가 사라집니다.

아래 버킷 설정은 추후 Blaze에서 서버 이미지 보관을 사용할 경우에 진행합니다. 브라우저에 보관했던 파일은 자동 전송되지 않습니다.

1. **Storage → 파일**에서 작품에 사용할 버킷 이름을 확인합니다. 이 프로젝트에서 Firebase Storage를 처음 사용하는 경우에만 **시작하기**로 버킷을 구성합니다. `FIT_FIREBASE_STORAGE_BUCKET`에는 `gs://`를 뺀 실제 버킷 이름을 입력합니다. 예를 들어 `example.firebasestorage.app` 형식입니다.
2. 학습 작품은 업로드 시 `todays-fit/{uid}/{projectId}/works/{fileId}`에 저장됩니다. 서버 계정에 해당 버킷의 객체 조회·생성·삭제 권한을 부여합니다. 버킷의 IAM과 ACL에서 해당 경로가 공개되는지 확인합니다. 레거시와 버킷을 공유한다면 기존 파일 접근에 미치는 영향을 확인한 후 접근 정책을 변경합니다. [Cloud Storage 공개 접근 방지](https://docs.cloud.google.com/storage/docs/public-access-prevention)

### 4. 서버 함수와 환경변수

이 앱의 서버 함수는 Netlify Functions에서 실행합니다.

1. Firebase **프로젝트 설정 → 일반 → 내 앱**에서 기존 웹 앱의 SDK 설정을 확인합니다. Netlify **Project configuration → Environment variables**의 Builds 범위에 아래 `VITE_` 값을 설정합니다. `.env.local`은 로컬 Vite 설정입니다.
2. Firebase 프로젝트에 연결된 서비스 계정을 준비합니다. Google Cloud Console **IAM 및 관리자 → IAM**에서 Auth 사용자 조회·생성·삭제와 기본 Firestore 읽기·쓰기 권한을 확인합니다. 조직에서 사전 정의 역할을 사용한다면 Firebase Authentication Admin과 Cloud Datastore User가 해당 권한을 포함합니다. **Cloud Storage → 버킷 → 해당 버킷 → 권한**에서 파일 조회·생성·삭제가 가능한 권한을 확인합니다. Storage Object User를 사용한다면 작품 버킷에 한해 부여합니다. 조직에서 키 발급을 관리한다면 관리자에게 해당 계정의 서버용 JSON 자격 증명을 요청합니다. [Firebase Admin SDK 설정](https://firebase.google.com/docs/admin/setup) · [Auth IAM 역할](https://docs.cloud.google.com/iam/docs/roles-permissions/firebaseauth) · [Firestore IAM](https://firebase.google.com/docs/firestore/security/iam) · [Storage IAM 역할](https://docs.cloud.google.com/storage/docs/access-control/iam-roles)
3. Netlify Functions 환경에 아래 `FIT_` 값을 등록합니다. 프로젝트 ID는 Firebase 웹 설정과 서비스 계정 JSON의 `project_id`에 맞춥니다. PIN 비밀값은 32자 이상 무작위 문자열을 사용합니다. 값을 교체하면 기존 PIN을 재발급해야 합니다. 서비스 계정 JSON과 PIN 비밀값의 보관 위치는 서버 환경변수입니다. [Netlify Functions 환경변수](https://docs.netlify.com/build/functions/environment-variables/)

| 범위 | 변수 | 값 |
| --- | --- | --- |
| Builds | `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_PROJECT_ID`, `VITE_FIREBASE_MESSAGING_SENDER_ID`, `VITE_FIREBASE_APP_ID` | 같은 Firebase 웹 앱의 SDK 설정 |
| Builds · 선택 | `VITE_FIREBASE_MEASUREMENT_ID`, `VITE_TODAYS_FIT_GOOGLE_AUTH`, `VITE_FIREBASE_STORAGE_BUCKET` | 측정 ID, 로그인 기본 `auto`, 기존 마음돌보기 버킷 |
| Functions | `FIT_FIREBASE_PROJECT_ID` | 대상 프로젝트 ID |
| Functions · 선택 | `FIT_FIREBASE_STORAGE_BUCKET` | Blaze에서 LMS 서버 이미지 보관을 사용할 경우 실제 버킷 이름 |
| Functions · 비밀 | `FIT_FIREBASE_SERVICE_ACCOUNT_JSON`, `FIT_PIN_PEPPER` | 서비스 계정 JSON 전체와 무작위 비밀값 |

4. 승인 후 GitHub 운영 브랜치에서 배포합니다. `netlify.toml`은 `npm run build && npm run build:functions`를 실행합니다. 게시 폴더는 `dist`이며, Netlify가 읽는 함수 폴더는 `netlify/generated/functions`입니다. 원본 함수는 `netlify/functions/fit-lms.mjs`에 있습니다. 빌드 로그에서 두 명령이 모두 실행됐는지 확인한 후 Functions 목록에서 `fit-lms` 배포를 확인합니다. [Netlify Functions 설정](https://docs.netlify.com/build/functions/configuration/)

`FIT_FIREBASE_SERVICE_ACCOUNT_JSON`에는 내려받은 서비스 계정 JSON의 전체 객체 텍스트를 붙여 넣습니다. 첫 글자는 `{`, 마지막 글자는 `}`이며, `private_key` 문자열 안의 줄바꿈 이스케이프(\n)를 유지합니다. `project_id`는 `FIT_FIREBASE_PROJECT_ID`와 일치해야 합니다. 두 비밀 환경변수는 Production과 **Contains secret values**로 설정합니다. Builds까지 포함되는 요금제에서는 운영 브랜치에 검토한 소스만 병합하고 Netlify 비밀 스캔을 켜 둡니다. [Netlify Secrets Controller](https://docs.netlify.com/build/environment-variables/secrets-controller/)

함수 빌드가 Firebase Auth, `jwks-rsa`, `jose`를 하나의 CommonJS 번들로 미리 묶습니다. Netlify는 ESM 진입점과 번들, Cloud Firestore 및 선택적 Storage 의존성을 배포합니다. 함수는 실험적 `NODE_OPTIONS` 플래그 없이도 실행됩니다. 배포 후 미인증 세션 요청이 HTTP 401을 반환하는지 확인합니다. 같은 `ERR_REQUIRE_ESM`이 보이면 배포 커밋과 빌드 로그의 함수 폴더가 위 설정과 일치하는지 확인합니다. [Netlify 함수 런타임](https://docs.netlify.com/build/functions/configuration/#nodejs-version-for-runtime)

### 5. Security Rules

1. Firebase 콘솔에서 프로젝트 ID와 `(default)` 데이터베이스를 확인합니다. **Firestore Database → 규칙**에서 현재 게시본 전체를 날짜와 함께 로컬에 백업합니다.
2. 현재 게시본이 테스트 모드의 전체 허용 규칙뿐이라면 편집기 전체를 [운영 후보 규칙](firebase/firestore.todays-fit.rules)으로 교체합니다. 일치하는 블록 중 하나라도 허용하면 요청이 통과하므로 기존 전체 허용 블록을 제거해야 합니다. `firebase.lms-emulator.json`은 같은 파일을 읽는 로컬 검증 설정입니다. [Firestore 규칙의 중첩](https://firebase.google.com/docs/firestore/security/rules-structure)
3. TODAY’S FIT 교사를 승인할 때 `todaysFitTeacherRoles/{Google 로그인 UID}`에 불리언 `active: true`를 등록합니다. 교사가 생성한 학급에는 해당 교사 UID가 자동으로 추가됩니다. 마음돌보기 대시보드를 쓰는 경우에는 기존 UI의 `VITE_FIREBASE_ADMIN_UIDS`에 있는 승인된 관리자 UID를 `legacyTeacherRoles/{UID}`에도 불리언 `active: true`로 등록합니다. 이 관리자는 학급 정보가 없는 레거시 컬렉션을 조회·삭제할 수 있습니다. 두 승인 문서는 Firebase 콘솔 또는 승인된 운영자 경로에서 관리합니다.
4. 권한 검토와 로컬 통합 검증 후 **게시**합니다. 규칙 플레이그라운드에서 미인증 읽기·쓰기 거부를 확인하고, 가상 학급으로 학생 본인·다른 학생·담당/미담당 교사 동작을 점검합니다. 실제 메인 앱 쓰기는 Admin SDK가 Firestore 규칙을 우회하므로 앱에서 별도로 검증합니다. [Firestore 규칙 시작하기](https://firebase.google.com/docs/firestore/security/get-started)
5. Spark에서는 Storage 규칙을 게시할 필요가 없습니다. 레거시 `student-drawings`의 파일 업로드·열람과 삭제는 별도 Storage 설정이 있는 경우에만 가능합니다. Blaze에서 TODAY’S FIT 서버 이미지를 활성화할 때는 [Storage 템플릿](firebase/storage.todays-fit.rules)의 `todays-fit` 블록을 기존 규칙의 `match /b/{bucket}/o` 안에 병합하고 기존 `student-drawings` 규칙을 유지합니다.

### 6. 배포 후 로그인 확인

1. 승인된 교사로 로그인하여 테스트 학급에 별명만 사용하는 테스트 계정을 발급합니다.
2. 학생이 **첫 로그인하기 전에** `todaysFitUsers`의 학생 UID가 **Authentication → 사용자**에 있는지 확인합니다.
3. 별도 브라우저 창에서 발급한 학습자 코드와 12자리 PIN으로 로그인합니다. 상단 코드, DESIGN BRIEF 진입, 저장 후 다시 로그인했을 때 이어지는 기록을 확인합니다.
4. 미승인 Google 계정에서 교사 승인 안내가 표시되는지 확인합니다. 학생 로그인에서 **학습 서버 함수를 찾을 수 없습니다**가 뜨면 접속 주소와 Netlify Functions 배포 여부를, **Firebase 프로젝트가 다릅니다**가 뜨면 Builds와 Functions의 프로젝트를 먼저 확인합니다.

수업 전에는 승인된 테스트 학급에서 다음 순서로 확인합니다.

1. **학생 관리**에서 학급 이름과 영문·숫자 학급 코드(예: `TEST2026`)를 입력합니다. 학급을 선택하면 **선택한 학급 ID**가 표시됩니다. 같은 값은 Firestore `todaysFitClasses`의 문서 ID이며 환경변수는 필요하지 않습니다.
2. `studentCode,displayName` 헤더 아래에 실제 명단과 겹치지 않는 가상 코드 두 개와 별명을 넣어 등록합니다. 같은 코드를 한 번 더 입력했을 때 중복으로 표시되는지 확인합니다. 교사 화면에서 발급된 테스트 PIN을 확인하고, **초기 로그인 정보 CSV**를 다운로드합니다. 이 CSV에는 평문 PIN이 있으므로 교사만 보관하고 학생에게는 각자의 PIN만 전달합니다. 배부가 끝나면 파일을 삭제합니다.
3. 학생 A로 의뢰 조건을 기록하고 첫 코디와 사전 예측을 저장합니다. TPO·날씨·활동을 설정해 추천을 생성합니다. A/B에서 걷기 시간을 바꾸고 실험을 저장한 뒤 재설계와 최종 스타일 보드를 제출합니다. 로그아웃 후 다시 로그인해 **이전 학습 이어하기**로 입력과 진행률이 복원되는지 확인합니다. 학생 B의 창에는 A의 기록이 표시되지 않아야 합니다.
4. 교사로 돌아와 **학습 과정**에서 A의 기록을 열어 피드백을 작성하고 **수정 요청**과 **재제출 필요**를 선택합니다. 학생 A의 창에서 피드백을 확인하고 보완·재제출합니다. 교사는 제출 버전 1·2를 비교하고 평가를 공개한 뒤, 학생이 공개 평가를 볼 수 있는지 확인합니다.
5. 교사 화면의 **CSV 내보내기**에서 여섯 CSV가 내려받아지고 PIN이 없는지, 공개 평가의 제출 버전과 최신 프로젝트 버전이 일치하는지 확인합니다. 테스트 계정을 비활성화하면 로그인과 기존 세션이 차단되어야 합니다. 활성화한 뒤 PIN을 재설정하고, 새 PIN이 동작하며 이전 PIN은 거부되는지 확인합니다.

### 7. Spark 수업 사용량 예시

학생 40명, 활성 탭 1개씩, 45분 수업 1회, 학생당 변경 저장 20회와 제출 1회, 교사 학급 현황 6회 조회 및 소수의 피드백·평가를 가정합니다.

| 작업 | 문서 읽기 추정 | 문서 쓰기 추정 |
| --- | ---: | ---: |
| 로그인과 프로젝트 열기 | 약 880 | 최대 160 |
| 변경 저장 800회 | 약 8,800 | 약 1,880–2,640 |
| 제출 40회 | 약 440 | 약 80–160 |
| 피드백 변경 없는 확인 600회 | 약 1,200 | 0 |
| 교사 현황 6회와 일부 피드백·평가 | 약 600–1,000 | 약 50–250 |
| 합계 | 약 12,000–12,400 | 약 2,200–3,300 |

40명 신규 발급은 별도이며, 사전 검사와 서버 재검사에서 코드 문서를 읽고 학생마다 Auth UID 1개와 Firestore 문서 2개를 생성합니다. 보이는 탭에서 약 3분마다 피드백을 확인하며 변경이 없으면 문서 목록을 다시 읽는 작업을 생략합니다. 교사는 **학급 현황 새로고침**으로 다른 학생의 최신 상태를 확인합니다. 위 수치는 재시도, 기존 앱 사용량, 더 많은 프로젝트와 피드백에 따라 달라집니다. 무료 Firestore 한도는 프로젝트당 하루 읽기 50,000회와 쓰기 20,000회, 저장 1 GiB이며 Netlify 함수 사용량은 별도입니다. [Firestore 한도](https://firebase.google.com/docs/firestore/quotas)

## 기말 요구사항 구현 체크리스트

| 요구사항 | 상태 | 확인 내용 |
| --- | --- | --- |
| §1 기존 프로젝트 분석·변경 브랜치·구조 재사용 | 완료 | Vite, 기존 경로, Firebase Auth·UID·기존 데이터 경로를 검토했습니다. `feature/todays-fit`에서 진행했습니다. |
| §2–5 수업 목표·9개 메뉴·진행률·3차시 안내 | 완료 | 50분씩 3차시, 수업 안내와 최종 보드 예시, 이전/다음, 학습 이어하기를 제공합니다. |
| §6 의뢰 조건 분석 | 완료 | 발표 인상과 작품을 들고 이동할 때의 조건을 따로 쓰고, 자신이 해결할 문제를 남깁니다. |
| §7 최초 코디와 사전 예측 | 완료 | 품목, 배색, 실루엣, 근거, 선택 이미지, 예측을 입력합니다. 최초로 저장한 예측을 실험에 사용합니다. |
| §8 착용 조건 입력 | 완료 | TPO, 예시 날씨, 활동, 0–120분 걷기, 핏, 색상 선택을 제공합니다. |
| §9 세 가지 룩과 추천 이유 | 완료 | 같은 입력을 다시 실행해 같은 3개 룩이 나오는 것을 확인했습니다. 도식과 착용 검증 안내를 제공합니다. |
| §10 통제 A/B 실험·기장 도식·관찰 이력 | 완료 | A→B 복제, 걷기 외 조건 잠금과 경고, 동일 룩 비교, 10/60분에서 LOOK 01 하의만 변화, 학생 기록 저장을 확인했습니다. |
| §11 작품 라이브러리·품목 교체·재설계 근거 | 완료 | 작품 등록·수정·제거, 선택 품목 교체, 전후 화면, 색상 팔레트와 수정 후 도식 첨부를 제공합니다. |
| §12 판단·동료 피드백·60초 발표·성찰 | 완료 | 학생 근거와 동료 피드백은 직접 작성합니다. 발표 틀은 저장한 관찰과 학생 입력에서 요점을 가져옵니다. |
| §13 보드 미리보기·수정·저장·새 프로젝트 | 완료 | 누락 항목이 있는 보드는 초안으로 저장합니다. 최종 보드는 통제 실험과 자작 의상, 수정 후 도식, 피드백 및 성찰을 확인합니다. |
| §13 A4 가로 인쇄와 PDF | 완료 | 예시 분량이 Chrome에서 A4 가로 한 장으로 출력됩니다. 기록이 길면 브라우저 배율이나 본문 분량을 조정할 수 있습니다. |
| 학생 계정·교사 과정 조회·자동 저장 | 완료 | Auth·Firestore 에뮬레이터에서 계정 두 개의 격리, 저장과 재로그인, 담당 교사 조회, 저장 충돌을 확인했습니다. |
| 교사 피드백·재제출·평가 | 완료 | 에뮬레이터에서 피드백 수정 이력, 읽음·응답, 새 제출 버전과 평가 공개 전후의 접근을 확인했습니다. |
| §14 기존 교사 대시보드·운영 권한 | 부분 구현 | 기존 URL과 UI, Firebase UID 검사, 원격 기록 서비스 연결을 복원했습니다. 미로그인 접근 차단을 확인했습니다. 실제 관리자 로그인과 운영 Security Rules는 미검증입니다. |
| §15 반응형·레이블·키보드 초점·모션 설정 | 완료 | 390px와 768px 화면, 메뉴, 초점 표시, 입력 레이블, SVG 설명, 감소된 모션 스타일을 확인했습니다. |
| §16 브라우저 저장·개인정보·이미지 검증 | 완료 | 기존 키와 분리하고 JPG·PNG·WebP의 파일 크기·서명·디코딩을 검사합니다. 실명·연락처·신체 치수는 필수가 아닙니다. |
| 오늘의 핏 원격 기록 운영 | 설정 필요 | 운영 프로젝트에 규칙 병합, 승인 교사 등록과 Netlify Functions 설정이 필요합니다. |
| §17, §18 실측 날씨·생성형 AI 성찰 | 미구현 | 선택 확장입니다. 기본 수업은 예시 날씨와 규칙 추천으로 운영됩니다. |
| §19 실행·빌드·브라우저 테스트 | 완료 | 단위 테스트, Firebase 활성/로컬 전용 빌드 및 Chrome 브라우저 회귀 테스트를 실행했습니다. |
| §19 실기기·실계정·운영 배포 검증 | 부분 구현 | 브라우저 에뮬레이션과 로컬 빌드/미리보기를 확인했습니다. 실기기와 운영 Firebase·Netlify는 이번 로컬 검증 범위 밖입니다. |
| §20 README와 배포 설정 | 완료 | 수업 사용, 저장 방식, 환경변수, 추천 한계, GitHub·Netlify 설정을 문서화했습니다. |

## 규칙의 한계와 확장

예를 들어 기본 LOOK 01은 걷기가 45분 이상이면 슬랙스 밑단을 신발 윗선보다 조금 짧게 제안하고, 같은 조건에서 재킷과 로퍼를 유지합니다. 이 기준은 한 변수를 관찰하기 위한 수업 규칙입니다. 실제 편안함과 보행의 변화는 소재, 여유분, 신발과 착용 동작을 함께 확인해야 합니다. 학습 데이터나 모델은 사용하지 않으며 교사 판단도 자동 점수로 환산하지 않습니다.

후속 확장은 실측 날씨, 서버리스 성찰 질문, 복수 의뢰 시나리오, XLSX 내보내기입니다. 과거 로컬 학습 자료는 기존 저장소에 보존되며 LMS로 자동 이전하는 기능은 없습니다. 운영 Google 팝업, 운영 규칙 병합과 Netlify 배포, 실기기는 해당 환경에서 별도로 검증해야 합니다.
