/* 시트형 전체 리스트 — Google Sheet 「PLUS 소싱 매트릭스」와 같은 열 순서로 딜을 한눈에 본다.
   머리글과 No.·상품명 열은 고정되고, 긴 글은 줄바꿈해 전부 보여 준다. 행을 누르면 딜 상세로 이동. */
import { RouteMarks } from "./Routes.jsx";
import { useNavigate } from "react-router-dom";
import { consensus, fmtDate } from "../lib.js";
import { Grade } from "./ui.jsx";

export default function SheetTable({ deals, height }) {
  const nav = useNavigate();
  return (
    <div className="card sheet-wrap" style={height ? { maxHeight: height } : undefined}>
      <table className="sheet">
        <thead>
          <tr>
            <th className="c-no">No.</th>
            <th className="c-name">상품명</th>
            <th className="c-lg">상품 설명</th>
            <th className="c-xl">국내외 사례</th>
            <th className="c-md">리스크/검토사항</th>
            <th>담당자</th>
            <th>심사일</th>
            <th title="최종 등급 (시트의 '우선순위')">우선순위</th>
            <th title="투표 평균으로 환산한 심사 등급">심사</th>
            <th className="c-md">순위 선정 사유</th>
            <th className="c-sm">검토 필요</th>
            <th title="오리지널 · 파트너 · 큐레이션 — 진하게: 확정, 테두리: 유력, 흐리게: 제외">추진 방식</th>
            <th className="c-sm">비히클</th>
          </tr>
        </thead>
        <tbody>
          {deals.map((d) => (
            <tr key={d.id} onClick={() => nav(`/deals/${d.id}`)}>
              <td className="c-no">{d.no ?? "신규"}</td>
              <td className="c-name">{d.name}{d.status === "review" && <div><span className="chip accent">심사중</span></div>}</td>
              <td className="c-lg">{d.summary}</td>
              <td className="c-xl">{d.cases}</td>
              <td className="c-md">{d.risks}</td>
              <td className="nowrap">{d.owner_name}</td>
              <td className="nowrap">{fmtDate(d.review_date)}</td>
              <td><Grade g={d.owner_grade} hidden={d.self_hidden} /></td>
              <td><Grade g={consensus(d)} /></td>
              <td className="c-md">{d.grade_reason}</td>
              <td className="c-sm">{d.next_action}</td>
              <td className="nowrap"><RouteMarks deal={d} /></td>
              <td className="c-sm">{d.vehicle}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
