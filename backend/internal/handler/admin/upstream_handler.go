package admin

import (
	"strconv"

	"github.com/Wei-Shaw/sub2api/internal/pkg/response"
	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/gin-gonic/gin"
)

type UpstreamHandler struct{ svc *service.UpstreamService }

func NewUpstreamHandler(svc *service.UpstreamService) *UpstreamHandler { return &UpstreamHandler{svc} }

func supplierID(c *gin.Context) (int64, bool) {
	if c.Param("id") == "" {
		return 0, true
	}
	id, err := strconv.ParseInt(c.Param("id"), 10, 64)
	if err != nil || id <= 0 {
		response.BadRequest(c, "Invalid supplier ID")
		return 0, false
	}
	return id, true
}
func (h *UpstreamHandler) List(c *gin.Context) {
	id, ok := supplierID(c)
	if !ok {
		return
	}
	list, err := h.svc.Suppliers(c.Request.Context(), id)
	if response.ErrorFrom(c, err) {
		return
	}
	if id != 0 {
		response.Success(c, list[0])
		return
	}
	response.Success(c, list)
}
func (h *UpstreamHandler) Options(c *gin.Context) {
	id, err := strconv.ParseInt(c.DefaultQuery("supplier_id", "0"), 10, 64)
	if err != nil {
		response.BadRequest(c, "Invalid supplier ID")
		return
	}
	page, size := response.ParsePagination(c)
	options, err := h.svc.Options(c.Request.Context(), c.Query("q"), id, page, size)
	if !response.ErrorFrom(c, err) {
		response.Success(c, options)
	}
}
func (h *UpstreamHandler) Save(c *gin.Context) {
	id, ok := supplierID(c)
	if !ok {
		return
	}
	var in service.SupplierInput
	if c.ShouldBindJSON(&in) != nil {
		response.BadRequest(c, "Invalid supplier")
		return
	}
	saved, err := h.svc.Save(c.Request.Context(), id, in)
	if !response.ErrorFrom(c, err) {
		response.Success(c, gin.H{"id": saved})
	}
}

func readUpstreamFilter(c *gin.Context) (service.UpstreamFilter, bool) {
	var filter service.UpstreamFilter
	if c.ShouldBindQuery(&filter) != nil || (c.Request.URL.Query().Has("supplier_id") && filter.SupplierID <= 0) || filter.Page < 1 || filter.Size < 1 {
		response.ErrorFrom(c, service.ErrUpstreamFilter)
		return filter, false
	}
	return filter, true
}
func (h *UpstreamHandler) Usage(c *gin.Context) {
	filter, ok := readUpstreamFilter(c)
	if !ok {
		return
	}
	report, err := h.svc.Usage(c.Request.Context(), filter)
	if !response.ErrorFrom(c, err) {
		response.Success(c, report)
	}
}

func (h *UpstreamHandler) Details(c *gin.Context) {
	filter, ok := readUpstreamFilter(c)
	if !ok {
		return
	}
	out, err := h.svc.Details(c.Request.Context(), filter, c.Query("parent"))
	if !response.ErrorFrom(c, err) {
		response.Success(c, out)
	}
}

func (h *UpstreamHandler) Preview(c *gin.Context) {
	var in service.PurchasePreview
	if c.ShouldBindJSON(&in) != nil {
		response.ErrorFrom(c, service.ErrPurchaseInput)
		return
	}
	out, err := h.svc.Preview(c.Request.Context(), in)
	if !response.ErrorFrom(c, err) {
		response.Success(c, out)
	}
}
